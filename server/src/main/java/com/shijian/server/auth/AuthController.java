package com.shijian.server.auth;

import com.shijian.server.user.UserAccount;
import com.shijian.server.user.UserAccountRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final UserAccountRepository users;
    private final PasswordEncoder passwords;
    private final TokenService tokens;
    public AuthController(UserAccountRepository users, PasswordEncoder passwords, TokenService tokens) {
        this.users = users; this.passwords = passwords; this.tokens = tokens;
    }
    public record Credentials(
            @NotBlank @Pattern(regexp = "^[a-zA-Z0-9_-]{3,32}$", message = "用户名须为 3 到 32 位字母、数字、下划线或连字符") String username,
            @NotBlank @Size(min = 8, max = 72, message = "密码长度须为 8 到 72 个字符") String password) {}
    public record Session(String token, String username, boolean created) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Session register(@Valid @RequestBody Credentials credentials) {
        String username = credentials.username().toLowerCase();
        if (users.existsByUsername(username)) throw new ResponseStatusException(HttpStatus.CONFLICT, "用户名已被使用");
        UserAccount user = users.save(new UserAccount(username, passwords.encode(credentials.password())));
        return new Session(tokens.issue(user.getId()), user.getUsername(), true);
    }

    @PostMapping("/login")
    public Session login(@Valid @RequestBody Credentials credentials) {
        UserAccount user = users.findByUsername(credentials.username().toLowerCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误"));
        if (!passwords.matches(credentials.password(), user.getPasswordHash()))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码错误");
        return new Session(tokens.issue(user.getId()), user.getUsername(), false);
    }
}
