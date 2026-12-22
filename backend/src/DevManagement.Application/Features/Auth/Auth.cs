using DevManagement.Application.Common;
using DevManagement.Domain.Authorization;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Exceptions;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Auth;

// ---- DTOs ------------------------------------------------------------------

public record CurrentUserDto(Guid Id, string FullName, string? Email, string? PhoneNumber, string? Designation,
    string? AvatarUrl, IReadOnlyList<string> Roles, IReadOnlyList<string> Permissions);

public record AuthResult(string AccessToken, DateTime AccessExpiresAt, string RefreshToken, DateTime RefreshExpiresAt,
    CurrentUserDto User);

public record SessionDto(Guid Id, string DeviceName, string? IpAddress, DateTime CreatedAt, DateTime LastActiveAt,
    bool IsCurrent);

// ---- Shared helpers --------------------------------------------------------

internal static class AuthHelper
{
    public static async Task<AuthResult> StartSessionAsync(IAppDbContext db, ITokenService tokens,
        IPermissionService permissions, ICurrentUser current, User user, CancellationToken ct)
    {
        var refresh = tokens.CreateRefreshToken();
        var session = UserSession.Start(user.Id, tokens.HashToken(refresh), DateTime.UtcNow + tokens.RefreshTokenLifetime,
            current.UserAgent, current.IpAddress);
        db.UserSessions.Add(session);
        user.RecordLogin();
        await db.SaveChangesAsync(ct);

        var access = tokens.CreateAccessToken(user, session.Id);
        var me = await BuildCurrentUserAsync(db, permissions, user.Id, ct);
        return new AuthResult(access.Token, access.ExpiresAt, refresh, session.ExpiresAt, me);
    }

    public static async Task<CurrentUserDto> BuildCurrentUserAsync(IAppDbContext db, IPermissionService permissions,
        Guid userId, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().Include(u => u.Roles).ThenInclude(r => r.Role)
            .FirstOrDefaultAsync(u => u.Id == userId, ct) ?? throw new UnauthorizedException();
        var perms = await permissions.GetPermissionsAsync(userId, ct);
        return new CurrentUserDto(user.Id, user.FullName, user.Email, user.PhoneNumber, user.Designation, user.AvatarUrl,
            user.Roles.Select(r => r.Role!.Name).ToList(), perms.OrderBy(p => p).ToList());
    }

    public static IRuleBuilderOptions<T, string> StrongPassword<T>(this IRuleBuilder<T, string> rule) =>
        rule.NotEmpty().WithMessage("Password is required.")
            .MinimumLength(8).WithMessage("Password must be at least 8 characters.")
            .Matches("[A-Za-z]").WithMessage("Password must contain a letter.")
            .Matches("[0-9]").WithMessage("Password must contain a number.");
}

// ---- Register --------------------------------------------------------------

public record RegisterCommand(string FullName, string? Email, string? PhoneNumber, string Password) : IRequest<AuthResult>;

public class RegisterValidator : AbstractValidator<RegisterCommand>
{
    public RegisterValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().WithMessage("Full name is required.").MaximumLength(120);
        RuleFor(x => x).Must(x => !string.IsNullOrWhiteSpace(x.Email) || !string.IsNullOrWhiteSpace(x.PhoneNumber))
            .WithName("email").WithMessage("Email or mobile number is required.");
        RuleFor(x => x.Email).EmailAddress().WithMessage("Email address is not valid.").MaximumLength(200)
            .When(x => !string.IsNullOrWhiteSpace(x.Email));
        RuleFor(x => x.PhoneNumber).Matches(@"^\+?[0-9\s\-]{7,20}$").WithMessage("Mobile number is not valid.")
            .When(x => !string.IsNullOrWhiteSpace(x.PhoneNumber));
        RuleFor(x => x.Password).StrongPassword();
    }
}

public class RegisterHandler(IAppDbContext db, IPasswordHasher hasher, ITokenService tokens,
    IPermissionService permissions, ICurrentUser current) : IRequestHandler<RegisterCommand, AuthResult>
{
    public async Task<AuthResult> Handle(RegisterCommand cmd, CancellationToken ct)
    {
        var email = User.NormalizeEmail(cmd.Email);
        var phone = User.NormalizePhone(cmd.PhoneNumber);
        if (email is not null && await db.Users.AnyAsync(u => u.Email == email, ct))
            throw new ConflictException("An account with this email already exists.");
        if (phone is not null && await db.Users.AnyAsync(u => u.PhoneNumber == phone, ct))
            throw new ConflictException("An account with this mobile number already exists.");

        var user = User.Create(cmd.FullName, email, phone, hasher.Hash(cmd.Password));

        // The very first account becomes Super Admin so someone can manage roles.
        var isFirst = !await db.Users.AnyAsync(ct);
        var roleName = isFirst ? SystemRoles.SuperAdmin : SystemRoles.User;
        var role = await db.Roles.FirstAsync(r => r.Name == roleName, ct);
        user.AssignRole(role.Id);

        db.Users.Add(user);
        await db.SaveChangesAsync(ct); // unique indexes still guard against two sign-ups at the same moment
        return await AuthHelper.StartSessionAsync(db, tokens, permissions, current, user, ct);
    }
}

// ---- Login -----------------------------------------------------------------

public record LoginCommand(string Identifier, string Password) : IRequest<AuthResult>;

public class LoginValidator : AbstractValidator<LoginCommand>
{
    public LoginValidator()
    {
        RuleFor(x => x.Identifier).NotEmpty().WithMessage("Email or mobile number is required.");
        RuleFor(x => x.Password).NotEmpty().WithMessage("Password is required.");
    }
}

public class LoginHandler(IAppDbContext db, IPasswordHasher hasher, ITokenService tokens,
    IPermissionService permissions, ICurrentUser current) : IRequestHandler<LoginCommand, AuthResult>
{
    public async Task<AuthResult> Handle(LoginCommand cmd, CancellationToken ct)
    {
        var id = cmd.Identifier.Trim();
        var email = id.Contains('@') ? User.NormalizeEmail(id) : null;
        var phone = email is null ? User.NormalizePhone(id) : null;

        var user = await db.Users.FirstOrDefaultAsync(u =>
            (email != null && u.Email == email) || (phone != null && u.PhoneNumber == phone), ct);

        if (user is null || !hasher.Verify(cmd.Password, user.PasswordHash))
            throw new DomainException("Email/mobile or password is incorrect.", "invalid_credentials");
        if (!user.IsActive)
            throw new ForbiddenException("Your account is disabled. Please contact an administrator.");

        return await AuthHelper.StartSessionAsync(db, tokens, permissions, current, user, ct);
    }
}

// ---- Refresh ---------------------------------------------------------------

public record RefreshTokenCommand(string? RefreshToken) : IRequest<AuthResult>;

public class RefreshTokenHandler(IAppDbContext db, ITokenService tokens, IPermissionService permissions,
    ICurrentUser current) : IRequestHandler<RefreshTokenCommand, AuthResult>
{
    public async Task<AuthResult> Handle(RefreshTokenCommand cmd, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(cmd.RefreshToken)) throw new UnauthorizedException();
        var hash = tokens.HashToken(cmd.RefreshToken);

        var session = await db.UserSessions.FirstOrDefaultAsync(s => s.RefreshTokenHash == hash, ct);
        if (session is null || !session.IsActive) throw new UnauthorizedException();

        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == session.UserId, ct);
        if (user is null || !user.IsActive) { session.Revoke(); await db.SaveChangesAsync(ct); throw new UnauthorizedException(); }

        // Rotate: the old refresh token stops working. Two tabs refreshing at once hit the
        // concurrency token (xmin), and the loser gets a 401 and simply retries with the new cookie.
        var refresh = tokens.CreateRefreshToken();
        session.Rotate(tokens.HashToken(refresh), DateTime.UtcNow + tokens.RefreshTokenLifetime, current.IpAddress);
        await db.SaveChangesAsync(ct);

        var access = tokens.CreateAccessToken(user, session.Id);
        var me = await AuthHelper.BuildCurrentUserAsync(db, permissions, user.Id, ct);
        return new AuthResult(access.Token, access.ExpiresAt, refresh, session.ExpiresAt, me);
    }
}

// ---- Logout ----------------------------------------------------------------

public record LogoutCommand(string? RefreshToken) : IRequest;

public class LogoutHandler(IAppDbContext db, ITokenService tokens) : IRequestHandler<LogoutCommand>
{
    public async Task Handle(LogoutCommand cmd, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(cmd.RefreshToken)) return;
        var hash = tokens.HashToken(cmd.RefreshToken);
        var session = await db.UserSessions.FirstOrDefaultAsync(s => s.RefreshTokenHash == hash, ct);
        if (session is null) return;
        session.Revoke();
        await db.SaveChangesAsync(ct);
    }
}

// ---- Me / sessions / password ---------------------------------------------

public record GetCurrentUserQuery : IRequest<CurrentUserDto>;

public class GetCurrentUserHandler(IAppDbContext db, IPermissionService permissions, ICurrentUser current)
    : IRequestHandler<GetCurrentUserQuery, CurrentUserDto>
{
    public Task<CurrentUserDto> Handle(GetCurrentUserQuery q, CancellationToken ct) =>
        AuthHelper.BuildCurrentUserAsync(db, permissions, current.UserId, ct);
}

public record GetMySessionsQuery : IRequest<IReadOnlyList<SessionDto>>;

public class GetMySessionsHandler(IAppDbContext db, ICurrentUser current)
    : IRequestHandler<GetMySessionsQuery, IReadOnlyList<SessionDto>>
{
    public async Task<IReadOnlyList<SessionDto>> Handle(GetMySessionsQuery q, CancellationToken ct)
    {
        var now = DateTime.UtcNow;
        return await db.UserSessions.AsNoTracking()
            .Where(s => s.UserId == current.UserId && s.RevokedAt == null && s.ExpiresAt > now)
            .OrderByDescending(s => s.LastActiveAt)
            .Select(s => new SessionDto(s.Id, s.DeviceName, s.IpAddress, s.CreatedAt, s.LastActiveAt, s.Id == current.SessionId))
            .ToListAsync(ct);
    }
}

public record RevokeSessionCommand(Guid SessionId) : IRequest;

public class RevokeSessionHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<RevokeSessionCommand>
{
    public async Task Handle(RevokeSessionCommand cmd, CancellationToken ct)
    {
        var session = await db.UserSessions.FirstOrDefaultAsync(s => s.Id == cmd.SessionId && s.UserId == current.UserId, ct)
            ?? throw new NotFoundException("Session");
        session.Revoke();
        await db.SaveChangesAsync(ct);
    }
}

public record ChangePasswordCommand(string CurrentPassword, string NewPassword) : IRequest;

public class ChangePasswordValidator : AbstractValidator<ChangePasswordCommand>
{
    public ChangePasswordValidator()
    {
        RuleFor(x => x.CurrentPassword).NotEmpty().WithMessage("Current password is required.");
        RuleFor(x => x.NewPassword).StrongPassword();
    }
}

public class ChangePasswordHandler(IAppDbContext db, IPasswordHasher hasher, ICurrentUser current)
    : IRequestHandler<ChangePasswordCommand>
{
    public async Task Handle(ChangePasswordCommand cmd, CancellationToken ct)
    {
        var user = await db.Users.FirstAsync(u => u.Id == current.UserId, ct);
        if (!hasher.Verify(cmd.CurrentPassword, user.PasswordHash))
            throw new DomainException("Current password is incorrect.");
        user.ChangePassword(hasher.Hash(cmd.NewPassword));

        // Sign out every other device.
        var others = await db.UserSessions
            .Where(s => s.UserId == user.Id && s.RevokedAt == null && s.Id != current.SessionId).ToListAsync(ct);
        others.ForEach(s => s.Revoke());
        await db.SaveChangesAsync(ct);
    }
}
