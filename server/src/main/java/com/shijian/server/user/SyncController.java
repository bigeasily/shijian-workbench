package com.shijian.server.user;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.shijian.server.auth.TokenFilter;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

@RestController
@RequestMapping("/api/sync")
public class SyncController {
    private static final int MAX_SNAPSHOT_BYTES = 10_000_000;
    private final UserSnapshotRepository snapshots;
    private final ObjectMapper mapper;
    public SyncController(UserSnapshotRepository snapshots, ObjectMapper mapper) { this.snapshots = snapshots; this.mapper = mapper; }
    public record SnapshotResponse(JsonNode data, Instant updatedAt) {}

    @GetMapping
    public SnapshotResponse get(HttpServletRequest request) {
        long userId = currentUser(request);
        return snapshots.findById(userId)
                .map(row -> response(row))
                .orElseGet(() -> new SnapshotResponse(mapper.createObjectNode(), null));
    }

    @PutMapping
    @Transactional
    public SnapshotResponse put(HttpServletRequest request, @RequestBody JsonNode data) {
        long userId = currentUser(request);
        if (data == null || !data.isObject()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "同步数据格式无效");
        try {
            String json = mapper.writeValueAsString(data);
            if (json.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > MAX_SNAPSHOT_BYTES)
                throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "同步数据超过 10 MB 限制");
            UserSnapshot row = snapshots.findById(userId).orElseGet(() -> new UserSnapshot(userId, json));
            row.replace(json);
            snapshots.save(row);
            return response(row);
        } catch (ResponseStatusException exception) { throw exception; }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "同步数据无法读取"); }
    }

    private SnapshotResponse response(UserSnapshot row) {
        try { return new SnapshotResponse(mapper.readTree(row.getDataJson()), row.getUpdatedAt()); }
        catch (Exception exception) { throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "无法读取云端数据"); }
    }
    private long currentUser(HttpServletRequest request) {
        Object value = request.getAttribute(TokenFilter.USER_ID_ATTRIBUTE);
        if (!(value instanceof Long userId)) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "请先登录");
        return userId;
    }
}
