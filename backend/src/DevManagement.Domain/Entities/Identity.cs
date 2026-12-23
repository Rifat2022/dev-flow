using DevManagement.Domain.Authorization;
using DevManagement.Domain.Common;
using DevManagement.Domain.Exceptions;

namespace DevManagement.Domain.Entities;

public class User : BaseEntity
{
    public string FullName { get; private set; } = default!;
    public string? Email { get; private set; }
    public string? PhoneNumber { get; private set; }
    public string PasswordHash { get; private set; } = default!;
    public string? Designation { get; private set; }
    public string? AvatarUrl { get; private set; }
    /// <summary>Where the photo is kept in file storage; AvatarUrl is the address the browser loads it from.</summary>
    public string? AvatarPath { get; private set; }
    public bool IsActive { get; private set; } = true;
    public DateTime? LastLoginAt { get; private set; }

    public List<UserRole> Roles { get; private set; } = [];
    public List<UserPermission> ExtraPermissions { get; private set; } = [];

    private User() { }

    public static User Create(string fullName, string? email, string? phone, string passwordHash)
    {
        if (string.IsNullOrWhiteSpace(fullName)) throw new DomainException("Full name is required.");
        email = NormalizeEmail(email);
        phone = NormalizePhone(phone);
        if (email is null && phone is null) throw new DomainException("Email or mobile number is required.");

        return new User { FullName = fullName.Trim(), Email = email, PhoneNumber = phone, PasswordHash = passwordHash };
    }

    public static string? NormalizeEmail(string? email) =>
        string.IsNullOrWhiteSpace(email) ? null : email.Trim().ToLowerInvariant();

    /// <summary>Keeps a leading + and the digits only, so "+880 1711-000000" and "+8801711000000" match.</summary>
    public static string? NormalizePhone(string? phone)
    {
        if (string.IsNullOrWhiteSpace(phone)) return null;
        var trimmed = phone.Trim();
        var digits = new string(trimmed.Where(char.IsDigit).ToArray());
        if (digits.Length == 0) return null;
        return trimmed.StartsWith('+') ? "+" + digits : digits;
    }

    public void UpdateProfile(string fullName, string? designation, string? email, string? phone)
    {
        if (string.IsNullOrWhiteSpace(fullName)) throw new DomainException("Full name is required.");
        email = NormalizeEmail(email);
        phone = NormalizePhone(phone);
        if (email is null && phone is null) throw new DomainException("Email or mobile number is required.");
        FullName = fullName.Trim();
        Designation = designation?.Trim();
        Email = email;
        PhoneNumber = phone;
        Touch();
    }

    public void SetAvatar(string? path, string? url) { AvatarPath = path; AvatarUrl = path is null ? null : url; Touch(); }
    public void ChangePassword(string newHash) { PasswordHash = newHash; Touch(); }
    public void RecordLogin() => LastLoginAt = DateTime.UtcNow;
    public void SetActive(bool active) { IsActive = active; Touch(); }

    public void AssignRole(Guid roleId)
    {
        if (Roles.All(r => r.RoleId != roleId)) Roles.Add(new UserRole(Id, roleId));
    }

    public void SetRoles(IEnumerable<Guid> roleIds)
    {
        var wanted = roleIds.Distinct().ToHashSet();
        Roles.RemoveAll(r => !wanted.Contains(r.RoleId));
        foreach (var id in wanted) AssignRole(id);
        Touch();
    }

    public void SetExtraPermissions(IEnumerable<string> keys)
    {
        var wanted = keys.Distinct().ToHashSet();
        var unknown = wanted.FirstOrDefault(k => !Permissions.Exists(k));
        if (unknown is not null) throw new DomainException($"Unknown permission '{unknown}'.");
        ExtraPermissions.RemoveAll(p => !wanted.Contains(p.PermissionKey));
        foreach (var key in wanted.Where(k => ExtraPermissions.All(p => p.PermissionKey != k)))
            ExtraPermissions.Add(new UserPermission(Id, key));
        Touch();
    }
}

public class UserRole
{
    public Guid UserId { get; private set; }
    public Guid RoleId { get; private set; }
    public Role? Role { get; private set; }

    private UserRole() { }
    public UserRole(Guid userId, Guid roleId) { UserId = userId; RoleId = roleId; }
}

/// <summary>A permission given to one user on top of the user's roles.</summary>
public class UserPermission
{
    public Guid UserId { get; private set; }
    public string PermissionKey { get; private set; } = default!;

    private UserPermission() { }
    public UserPermission(Guid userId, string key) { UserId = userId; PermissionKey = key; }
}

public class Role : BaseEntity
{
    public string Name { get; private set; } = default!;
    public string? Description { get; private set; }
    /// <summary>System roles can be edited but not deleted or renamed.</summary>
    public bool IsSystem { get; private set; }
    public List<RolePermission> Permissions { get; private set; } = [];

    private Role() { }

    public static Role Create(string name, string? description, IEnumerable<string> permissions, bool isSystem = false)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new DomainException("Role name is required.");
        var role = new Role { Name = name.Trim(), Description = description?.Trim(), IsSystem = isSystem };
        role.SetPermissions(permissions);
        return role;
    }

    public void Update(string name, string? description)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new DomainException("Role name is required.");
        if (IsSystem && name.Trim() != Name) throw new DomainException("A system role cannot be renamed.");
        Name = name.Trim();
        Description = description?.Trim();
        Touch();
    }

    public void SetPermissions(IEnumerable<string> keys)
    {
        var wanted = keys.Distinct().ToHashSet();
        var unknown = wanted.FirstOrDefault(k => !Authorization.Permissions.Exists(k));
        if (unknown is not null) throw new DomainException($"Unknown permission '{unknown}'.");
        Permissions.RemoveAll(p => !wanted.Contains(p.PermissionKey));
        foreach (var key in wanted.Where(k => Permissions.All(p => p.PermissionKey != k)))
            Permissions.Add(new RolePermission(Id, key));
        Touch();
    }

    public void EnsureCanDelete()
    {
        if (IsSystem) throw new DomainException("A system role cannot be deleted.");
    }
}

public class RolePermission
{
    public Guid RoleId { get; private set; }
    public string PermissionKey { get; private set; } = default!;

    private RolePermission() { }
    public RolePermission(Guid roleId, string key) { RoleId = roleId; PermissionKey = key; }
}

/// <summary>One signed-in device. Holds the hash of its current refresh token (rotated on every refresh).</summary>
public class UserSession : BaseEntity
{
    public Guid UserId { get; private set; }
    public string RefreshTokenHash { get; private set; } = default!;
    public string DeviceName { get; private set; } = default!;
    public string? UserAgent { get; private set; }
    public string? IpAddress { get; private set; }
    public DateTime ExpiresAt { get; private set; }
    public DateTime LastActiveAt { get; private set; }
    public DateTime? RevokedAt { get; private set; }

    public bool IsActive => RevokedAt is null && ExpiresAt > DateTime.UtcNow;

    private UserSession() { }

    public static UserSession Start(Guid userId, string tokenHash, DateTime expiresAt, string? userAgent, string? ip) => new()
    {
        UserId = userId,
        RefreshTokenHash = tokenHash,
        ExpiresAt = expiresAt,
        UserAgent = userAgent,
        IpAddress = ip,
        DeviceName = DescribeDevice(userAgent),
        LastActiveAt = DateTime.UtcNow
    };

    public void Rotate(string newHash, DateTime expiresAt, string? ip)
    {
        if (!IsActive) throw new UnauthorizedException();
        RefreshTokenHash = newHash;
        ExpiresAt = expiresAt;
        IpAddress = ip ?? IpAddress;
        LastActiveAt = DateTime.UtcNow;
    }

    public void Revoke() => RevokedAt ??= DateTime.UtcNow;

    /// <summary>A short, readable label such as "Chrome on Windows".</summary>
    private static string DescribeDevice(string? ua)
    {
        if (string.IsNullOrWhiteSpace(ua)) return "Unknown device";
        string browser = ua.Contains("Edg/") ? "Edge" : ua.Contains("OPR/") ? "Opera" : ua.Contains("Chrome/") ? "Chrome"
            : ua.Contains("Firefox/") ? "Firefox" : ua.Contains("Safari/") ? "Safari" : "Browser";
        string os = ua.Contains("Android") ? "Android" : ua.Contains("iPhone") || ua.Contains("iPad") ? "iOS"
            : ua.Contains("Windows") ? "Windows" : ua.Contains("Mac OS") ? "macOS" : ua.Contains("Linux") ? "Linux" : "Unknown OS";
        return $"{browser} on {os}";
    }
}
