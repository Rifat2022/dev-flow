using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using DevManagement.Application.Common;
using DevManagement.Application.Features.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Options;

namespace DevManagement.API.Infrastructure;

/// <summary>The signed-in user, taken from the JWT claims of the current request.</summary>
public class CurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    private ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public Guid UserId => Guid.TryParse(Principal?.FindFirstValue(JwtRegisteredClaimNames.Sub), out var id) ? id : Guid.Empty;
    public Guid? SessionId => Guid.TryParse(Principal?.FindFirstValue(JwtRegisteredClaimNames.Sid), out var id) ? id : null;
    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;
    public string? IpAddress => accessor.HttpContext?.Connection.RemoteIpAddress?.ToString();
    public string? UserAgent => accessor.HttpContext?.Request.Headers.UserAgent.ToString();
}

// ---- Permission-based authorization ----------------------------------------
// [HasPermission("tasks.view")] creates the policy "perm:tasks.view" on the fly.

public class HasPermissionAttribute(string permission) : AuthorizeAttribute(PermissionPolicyProvider.Prefix + permission);

public record PermissionRequirement(string Permission) : IAuthorizationRequirement;

public class PermissionPolicyProvider(IOptions<AuthorizationOptions> options) : DefaultAuthorizationPolicyProvider(options)
{
    public const string Prefix = "perm:";

    public override async Task<AuthorizationPolicy?> GetPolicyAsync(string policyName)
    {
        if (!policyName.StartsWith(Prefix)) return await base.GetPolicyAsync(policyName);
        return new AuthorizationPolicyBuilder().RequireAuthenticatedUser()
            .AddRequirements(new PermissionRequirement(policyName[Prefix.Length..])).Build();
    }
}

public class PermissionHandler(IServiceScopeFactory scopes) : AuthorizationHandler<PermissionRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, PermissionRequirement requirement)
    {
        if (!Guid.TryParse(context.User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId)) return;
        using var scope = scopes.CreateScope();
        var permissions = await scope.ServiceProvider.GetRequiredService<IPermissionService>().GetPermissionsAsync(userId);
        if (permissions.Contains(requirement.Permission)) context.Succeed(requirement);
    }
}

// ---- Auth cookies --------------------------------------------------------------

public static class AuthCookies
{
    public const string Access = "dm_access";
    public const string Refresh = "dm_refresh";

    public static void Write(HttpResponse response, AuthResult result, bool secure)
    {
        var (app, auth) = Paths(response);
        response.Cookies.Append(Access, result.AccessToken, Options(result.RefreshExpiresAt, secure, app));
        // The refresh token is sent only to the auth endpoints.
        response.Cookies.Append(Refresh, result.RefreshToken, Options(result.RefreshExpiresAt, secure, auth));
    }

    public static void Clear(HttpResponse response, bool secure)
    {
        var (app, auth) = Paths(response);
        response.Cookies.Delete(Access, Options(DateTime.UtcNow, secure, app));
        response.Cookies.Delete(Refresh, Options(DateTime.UtcNow, secure, auth));
    }

    /// <summary>Cookie paths under the app's sub-path, e.g. "/dev-flow" and "/dev-flow/api/auth" on IIS, "/" and "/api/auth" locally.</summary>
    private static (string App, string Auth) Paths(HttpResponse response)
    {
        var basePath = response.HttpContext.Request.PathBase.Value?.TrimEnd('/') ?? "";
        return (basePath.Length == 0 ? "/" : basePath, basePath + "/api/auth");
    }

    private static CookieOptions Options(DateTime expires, bool secure, string path) => new()
    {
        HttpOnly = true,              // JavaScript cannot read the tokens (XSS-safe)
        Secure = secure,
        SameSite = SameSiteMode.Strict, // not sent from other sites (CSRF-safe)
        Expires = expires,
        Path = path
    };
}
