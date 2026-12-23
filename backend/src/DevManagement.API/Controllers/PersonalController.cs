using DevManagement.API.Infrastructure;
using DevManagement.Application.Features.Personal;
using DevManagement.Application.Features.Reports;
using DevManagement.Domain.Authorization;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DevManagement.API.Controllers;

[ApiController]
[Route("api/calendar")]
[HasPermission(Permissions.CalendarUse)]
public class CalendarController(ISender mediator) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<CalendarEventDto>> List([FromQuery] DateTime from, [FromQuery] DateTime to, [FromQuery] Guid? userId, CancellationToken ct) =>
        mediator.Send(new GetCalendarEventsQuery(from, to, userId), ct);

    [HttpPost]
    public Task<Guid> Create(SaveCalendarEventCommand cmd, CancellationToken ct) => mediator.Send(cmd with { Id = null }, ct);

    [HttpPut("{id:guid}")]
    public Task<Guid> Update(Guid id, SaveCalendarEventCommand cmd, CancellationToken ct) => mediator.Send(cmd with { Id = id }, ct);

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteCalendarEventCommand(id), ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/notes")]
[HasPermission(Permissions.NotesUse)]
public class NotesController(ISender mediator) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<NoteDto>> List([FromQuery] string? search, CancellationToken ct) => mediator.Send(new GetNotesQuery(search), ct);

    [HttpPost]
    public Task<Guid> Create(SaveNoteCommand cmd, CancellationToken ct) => mediator.Send(cmd with { Id = null }, ct);

    [HttpPut("{id:guid}")]
    public Task<Guid> Update(Guid id, SaveNoteCommand cmd, CancellationToken ct) => mediator.Send(cmd with { Id = id }, ct);

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteNoteCommand(id), ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/audio"), RequestSizeLimit(30_000_000)]
    public async Task<IActionResult> UploadAudio(Guid id, IFormFile file, [FromForm] int? durationSeconds, CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        await mediator.Send(new UploadNoteAudioCommand(id, stream, file.ContentType, durationSeconds), ct);
        return NoContent();
    }

    [HttpGet("{id:guid}/audio")]
    public async Task<IActionResult> Audio(Guid id, CancellationToken ct)
    {
        var file = await mediator.Send(new GetNoteAudioQuery(id), ct);
        return File(file.Content, file.ContentType, enableRangeProcessing: true);
    }

    [HttpDelete("{id:guid}/audio")]
    public async Task<IActionResult> DeleteAudio(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteNoteAudioCommand(id), ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/notifications")]
[Authorize]
public class NotificationsController(ISender mediator) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<NotificationDto>> List([FromQuery] bool unreadOnly, CancellationToken ct) =>
        mediator.Send(new GetNotificationsQuery(unreadOnly), ct);

    [HttpPost("read")]
    public async Task<IActionResult> ReadAll(CancellationToken ct)
    {
        await mediator.Send(new MarkNotificationsReadCommand(null), ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/read")]
    public async Task<IActionResult> Read(Guid id, CancellationToken ct)
    {
        await mediator.Send(new MarkNotificationsReadCommand(id), ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/reports")]
public class ReportsController(ISender mediator) : ControllerBase
{
    [HttpGet("dashboard"), HasPermission(Permissions.DashboardView)]
    public Task<DashboardDto> Dashboard([FromQuery] DateTime? dayStart, CancellationToken ct) =>
        mediator.Send(new GetDashboardQuery(dayStart), ct);

    [HttpGet("me"), HasPermission(Permissions.ReportsView)]
    public Task<MyReportDto> Mine([FromQuery] DateTime? from, [FromQuery] DateTime? to, CancellationToken ct) =>
        mediator.Send(new GetMyReportQuery(from, to), ct);

    /// <summary>A team member's report, for the lead of one of their projects.</summary>
    [HttpGet("users/{userId:guid}"), HasPermission(Permissions.ReportsView)]
    public Task<MyReportDto> Member(Guid userId, [FromQuery] DateTime? from, [FromQuery] DateTime? to, CancellationToken ct) =>
        mediator.Send(new GetMyReportQuery(from, to, userId), ct);

    /// <summary>People in the projects the signed-in user leads (for member reports and calendars).</summary>
    [HttpGet("team"), Authorize]
    public Task<IReadOnlyList<TeamMemberDto>> Team(CancellationToken ct) => mediator.Send(new GetMyTeamQuery(), ct);

    [HttpGet("projects/{projectId:guid}"), HasPermission(Permissions.ReportsView)]
    public Task<ProjectReportDto> Project(Guid projectId, [FromQuery] DateTime? from, [FromQuery] DateTime? to, CancellationToken ct) =>
        mediator.Send(new GetProjectReportQuery(projectId, from, to), ct);
}

/// <summary>Files only the signed-in user can see.</summary>
[ApiController]
[Route("api/my-resources")]
[Authorize]
public class MyResourcesController(ISender mediator) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<MyResourceDto>> List([FromQuery] string? search, CancellationToken ct) =>
        mediator.Send(new GetMyResourcesQuery(search), ct);

    [HttpPost, RequestSizeLimit(UploadLimits.Request)]
    public async Task<Guid> Upload([FromForm] string? title, [FromForm] string? description, [FromForm] string? folder, IFormFile file, CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        return await mediator.Send(new UploadMyResourceCommand(title, description, folder, stream, file.FileName, file.ContentType), ct);
    }

    [HttpGet("{id:guid}/download")]
    public async Task<IActionResult> Download(Guid id, CancellationToken ct)
    {
        var file = await mediator.Send(new DownloadMyResourceQuery(id), ct);
        return File(file.Content, file.ContentType, file.FileName, enableRangeProcessing: true);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteMyResourceCommand(id), ct);
        return NoContent();
    }
}
