// Sidecar shim：提供引擎辅助（GeoDataProvider）依赖的 ResourceItem 类型。
// 原定义位于 PkManager.Server/Controllers/ResourceController.cs（控制器文件，sidecar 不引入）。
// 保持同命名空间同形状，引擎源码零修改。

namespace PkManager.Server.Controllers;

public class ResourceItem
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public int? Slot { get; set; }
}
