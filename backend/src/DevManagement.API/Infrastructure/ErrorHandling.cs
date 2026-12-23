using DevManagement.Application.Common;
using DevManagement.Domain.Exceptions;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace DevManagement.API.Infrastructure;

/// <summary>Every error leaves the API in this one shape. The frontend shows Message in its error popup.</summary>
public record ApiError(int Status, string Code, string Message, IDictionary<string, string[]>? Errors, string TraceId);

public class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger, IHostEnvironment env) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception ex, CancellationToken ct)
    {
        var (status, code, message, errors) = ex switch
        {
            RequestValidationException v => (400, "validation", v.Message, v.Errors),
            UnauthorizedException u => (401, u.Code, u.Message, null),
            ForbiddenException f => (403, f.Code, f.Message, null),
            NotFoundException n => (404, n.Code, n.Message, null),
            ConflictException c => (409, c.Code, c.Message, null),
            DomainException d => (400, d.Code, d.Message, null),
            DbUpdateConcurrencyException => (409, "concurrency",
                "Someone else changed this item a moment ago. It has been reloaded, please try again.", null),
            DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.UniqueViolation } } =>
                (409, "duplicate", "This item already exists.", null),
            DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation } } =>
                (400, "reference", "This item is linked to something that does not exist or is still in use.", null),
            BadHttpRequestException { StatusCode: 413 } => (413, "too_large", "The file is larger than 200 MB.", null),
            BadHttpRequestException b => (400, "bad_request", b.Message, null),
            OperationCanceledException => (499, "cancelled", "The request was cancelled.", (IDictionary<string, string[]>?)null),
            _ => (500, "server_error", "Something went wrong on our side. Please try again.", null)
        };

        if (status >= 500) logger.LogError(ex, "Unhandled error on {Path}", http.Request.Path);
        else logger.LogInformation("{Status} {Code} on {Path}: {Message}", status, code, http.Request.Path, ex.Message);

        if (status == 500 && env.IsDevelopment()) message = ex.Message;

        http.Response.StatusCode = status;
        await http.Response.WriteAsJsonAsync(new ApiError(status, code, message, errors, http.TraceIdentifier), ct);
        return true;
    }
}
