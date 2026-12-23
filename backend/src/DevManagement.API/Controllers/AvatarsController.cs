using DevManagement.Application.Features.Admin;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DevManagement.API.Controllers;

/// <summary>Profile photos. The address carries a version (?v=), so a photo can be cached until it changes.</summary>
[ApiController]
[Route("api/avatars")]
[Authorize]
public class AvatarsController(ISender mediator) : ControllerBase
{
    [HttpGet("{userId:guid}")]
    public async Task<IActionResult> Get(Guid userId, CancellationToken ct)
    {
        var file = await mediator.Send(new GetAvatarQuery(userId), ct);
        Response.Headers.CacheControl = "private, max-age=2592000";
        return File(file.Content, file.ContentType);
    }
}
