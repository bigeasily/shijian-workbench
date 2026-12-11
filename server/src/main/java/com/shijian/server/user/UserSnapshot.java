package com.shijian.server.user;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "user_snapshot")
public class UserSnapshot {
    @Id
    private Long userId;
    @Lob @Column(nullable = false, columnDefinition = "LONGTEXT")
    private String dataJson;
    @Column(nullable = false)
    private Instant updatedAt = Instant.now();

    protected UserSnapshot() {}
    public UserSnapshot(Long userId, String dataJson) { this.userId = userId; this.dataJson = dataJson; }
    public String getDataJson() { return dataJson; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void replace(String dataJson) { this.dataJson = dataJson; this.updatedAt = Instant.now(); }
}
