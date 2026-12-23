using DevManagement.API.Infrastructure;
using DevManagement.Application.Features.Admin;
using DevManagement.Application.Features.Auth;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace DevManagement.API.Controllers;

public record AuthResponse(CurrentUserDto User, DateTime AccessExpiresAt);

[ApiController]
[Route("api/auth")]
public class AuthController(ISender mediator, IWebHostEnvironment env) : ControllerBase
{
    private bool Secure => !env.IsDevelopment() || Request.IsHttps;

    [HttpPost("register"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<AuthResponse> Register(RegisterCommand cmd, CancellationToken ct) => Issue(await mediator.Send(cmd, ct));

    [HttpPost("login"), AllowAnonymous, EnableRateLimiting("auth")]
    public async Task<AuthResponse> Login(LoginCommand cmd, CancellationToken ct) => Issue(await mediator.Send(cmd, ct));

    [HttpPost("refresh"), AllowAnonymous]
    public async Task<AuthResponse> Refresh(CancellationToken ct)
    {
        try
        {
            return Issue(await mediator.Send(new RefreshTokenCommand(Request.Cookies[AuthCookies.Refresh]), ct));
        }
        catch
        {
            AuthCookies.Clear(Response, Secure);
            throw;
        }
    }

    [HttpPost("logout"), AllowAnonymous]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        await mediator.Send(new LogoutCommand(Request.Cookies[AuthCookies.Refresh]), ct);
        AuthCookies.Clear(Response, Secure);
        return NoContent();
    }

    [HttpGet("me"), Authorize]
    public Task<CurrentUserDto> Me(CancellationToken ct) => mediator.Send(new GetCurrentUserQuery(), ct);

    [HttpPut("me"), Authorize]
    public async Task<CurrentUserDto> UpdateProfile(UpdateProfileCommand cmd, CancellationToken ct)
    {
        await mediator.Send(cmd, ct);
        return await mediator.Send(new GetCurrentUserQuery(), ct);
    }

    [HttpPost("me/avatar"), Authorize, RequestSizeLimit(6_000_000)]
    public async Task<CurrentUserDto> UploadAvatar(IFormFile file, CancellationToken ct)
    {
        await using (var stream = file.OpenReadStream()) await mediator.Send(new UploadAvatarCommand(stream), ct);
        return await mediator.Send(new GetCurrentUserQuery(), ct);
    }

    [HttpDelete("me/avatar"), Authorize]
    public async Task<CurrentUserDto> RemoveAvatar(CancellationToken ct)
    {
        await mediator.Send(new RemoveAvatarCommand(), ct);
        return await mediator.Send(new GetCurrentUserQuery(), ct);
    }

    [HttpPost("change-password"), Authorize]
    public async Task<IActionResult> ChangePassword(ChangePasswordCommand cmd, CancellationToken ct)
    {
        await mediator.Send(cmd, ct);
        return NoContent();
    }

    [HttpGet("sessions"), Authorize]
    public Task<IReadOnlyList<SessionDto>> Sessions(CancellationToken ct) => mediator.Send(new GetMySessionsQuery(), ct);

    [HttpDelete("sessions/{id:guid}"), Authorize]
    public async Task<IActionResult> RevokeSession(Guid id, CancellationToken ct)
    {
        await mediator.Send(new RevokeSessionCommand(id), ct);
        return NoContent();
    }

    private AuthResponse Issue(AuthResult result)
    {
        AuthCookies.Write(Response, result, Secure);
        return new AuthResponse(result.User, result.AccessExpiresAt);
    }
}
