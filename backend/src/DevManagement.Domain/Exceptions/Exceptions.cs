namespace DevManagement.Domain.Exceptions;

/// <summary>A business rule was broken. Shown to the user as is (HTTP 400).</summary>
public class DomainException(string message, string code = "business_rule") : Exception(message)
{
    public string Code { get; } = code;
}

/// <summary>HTTP 404.</summary>
public class NotFoundException(string entity, object? key = null)
    : DomainException(key is null ? $"{entity} was not found." : $"{entity} ({key}) was not found.", "not_found");

/// <summary>HTTP 403.</summary>
public class ForbiddenException(string message = "You do not have permission to do this.")
    : DomainException(message, "forbidden");

/// <summary>HTTP 409.</summary>
public class ConflictException(string message) : DomainException(message, "conflict");

/// <summary>HTTP 401.</summary>
public class UnauthorizedException(string message = "Your session has expired. Please sign in again.")
    : DomainException(message, "unauthorized");
