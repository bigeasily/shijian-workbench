package com.shijian.server.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.Base64;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class TokenService {
    private final byte[] secret;
    private final long tokenDays;
    public TokenService(@Value("${app.token-secret}") String secret, @Value("${app.token-days}") long tokenDays) {
        this.secret = secret.getBytes(StandardCharsets.UTF_8);
        this.tokenDays = tokenDays;
    }
    public String issue(long userId) {
        long expiry = Instant.now().plusSeconds(tokenDays * 86400).getEpochSecond();
        String payload = userId + ":" + expiry;
        String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(payload.getBytes(StandardCharsets.UTF_8));
        return encoded + "." + sign(encoded);
    }
    public Long verify(String token) {
        try {
            String[] parts = token.split("\\.", -1);
            if (parts.length != 2 || !MessageDigest.isEqual(sign(parts[0]).getBytes(StandardCharsets.UTF_8), parts[1].getBytes(StandardCharsets.UTF_8))) return null;
            String[] claims = new String(Base64.getUrlDecoder().decode(parts[0]), StandardCharsets.UTF_8).split(":", -1);
            long userId = Long.parseLong(claims[0]);
            long expiry = Long.parseLong(claims[1]);
            return expiry > Instant.now().getEpochSecond() ? userId : null;
        } catch (Exception ignored) { return null; }
    }
    private String sign(String value) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception exception) { throw new IllegalStateException("Unable to sign access token", exception); }
    }
}
