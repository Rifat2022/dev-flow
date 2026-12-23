namespace DevManagement.API.Infrastructure;

/// <summary>
/// Files may be up to 200 MB (Storage:MaxFileSizeMb). A request is allowed a little more for the form fields around the file.
/// IIS has its own limit in web.config (maxAllowedContentLength), keep it the same as Request.
/// </summary>
public static class UploadLimits
{
    public const long Request = 210L * 1024 * 1024;
}
