using FluentValidation;
using MediatR;

namespace DevManagement.Application.Common;

/// <summary>Input errors, keyed by field name. Returned as HTTP 400 with the list of errors.</summary>
public class RequestValidationException(IDictionary<string, string[]> errors)
    : Exception(errors.Values.SelectMany(v => v).FirstOrDefault() ?? "Some fields are not valid.")
{
    public IDictionary<string, string[]> Errors { get; } = errors;
}

/// <summary>Runs every FluentValidation validator of a request before its handler.</summary>
public class ValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators)
    : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{
    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken ct)
    {
        if (!validators.Any()) return await next();

        var context = new ValidationContext<TRequest>(request);
        var results = await Task.WhenAll(validators.Select(v => v.ValidateAsync(context, ct)));
        var errors = results.SelectMany(r => r.Errors).Where(e => e is not null)
            .GroupBy(e => char.ToLowerInvariant(e.PropertyName[0]) + e.PropertyName[1..])
            .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).Distinct().ToArray());

        if (errors.Count > 0) throw new RequestValidationException(errors);
        return await next();
    }
}

public record PagedResult<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize);

public record UserBrief(Guid Id, string FullName, string? AvatarUrl, string? Designation);
