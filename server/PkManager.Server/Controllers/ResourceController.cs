using System.Collections.Concurrent;
using Dapper;
using Microsoft.AspNetCore.Mvc;
using Npgsql;
using PKHeX.Core;
using PkManager.Server.Helpers;
using PkManager.Server.Models.Response;
using PkManager.Server.Services; // ResourceEngine（P0 复用）

namespace PkManager.Server.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ResourceController : LocalizedControllerBase
{
    private readonly UserContext _userContext;
    private readonly NpgsqlConnection _db;
    private readonly IGeoDataProvider _geoDataProvider;
    private readonly ILanguageResolver _langResolver;
    private readonly IPkhexStringProvider _pkhexStrings;

    // Cache: species ID → valid ability IDs（已移至 ResourceEngine，P0 复用）
    // 37 个球种 item ID（与 PKHeX GameStrings.cs:54 Items_Ball 一致）
    private static readonly int[] BallItemIds =
    {
        0,    1,    2,    3,    4,    5,    6,    7,    8,    9,
        10,   11,   12,   13,   14,   15,   16,   492,  493,  494,
        495,  496,  497,  498,  499,  576,  851,
        1785, 1710, 1711, 1712, 1713, 1746, 1747, 1748, 1749, 1750, 1771,
    };

    public ResourceController(
        UserContext userContext,
        NpgsqlConnection db,
        IGeoDataProvider geoDataProvider,
        ILanguageResolver langResolver,
        IPkhexStringProvider pkhexStrings)
    {
        _userContext = userContext;
        _db = db;
        _geoDataProvider = geoDataProvider;
        _langResolver = langResolver;
        _pkhexStrings = pkhexStrings;
    }

    private string ResolveLang(string? lang) => _langResolver.ResolveOrDefault(lang);

    /// <summary>
    /// 宝可梦物种列表（DB 优先，PKHeX 回退）
    /// </summary>
    [HttpGet("species")]
    public async Task<ActionResult<ApiResponse<List<ResourceItem>>>> Species([FromQuery] int? generation, [FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        // 优先从 DB 读取
        var langCode = ResolveLang(lang);
        var items = (await _db.QueryAsync<ResourceItem>(
            "SELECT id, name FROM res_species WHERE lang = @Lang AND id >= 1 AND name != '' ORDER BY id",
            new { Lang = langCode }))
            .ToList();

        if (items.Count > 0)
            return Ok(ApiResponse<List<ResourceItem>>.Ok(items));

        // 回退 PKHeX（DB 未播种）
        var strings = _pkhexStrings.GetStrings(langCode);
        for (int i = 1; i < strings.Species.Count; i++)
        {
            var name = strings.Species[i];
            if (!string.IsNullOrEmpty(name))
                items.Add(new ResourceItem { Id = i, Name = name });
        }

        return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
    }

    /// <summary>
    /// 招式列表（DB 优先，PKHeX 回退）
    /// </summary>
    [HttpGet("moves")]
    public async Task<ActionResult<ApiResponse<List<ResourceItem>>>> Moves([FromQuery] int? generation, [FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        var langCode = ResolveLang(lang);
        var items = (await _db.QueryAsync<ResourceItem>(
            "SELECT id, name FROM res_moves WHERE lang = @Lang AND id >= 1 AND name != '' ORDER BY id",
            new { Lang = langCode }))
            .ToList();

        if (items.Count > 0)
            return Ok(ApiResponse<List<ResourceItem>>.Ok(items));

        // 回退 PKHeX
        var strings = _pkhexStrings.GetStrings(langCode);
        for (int i = 1; i < strings.Move.Count; i++)
        {
            var name = strings.Move[i];
            if (!string.IsNullOrEmpty(name))
                items.Add(new ResourceItem { Id = i, Name = name });
        }

        return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
    }

    /// <summary>
    /// 特性列表（DB 优先，PKHeX 回退）
    /// </summary>
    [HttpGet("abilities")]
    public async Task<ActionResult<ApiResponse<List<ResourceItem>>>> Abilities([FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        var langCode = ResolveLang(lang);
        var items = (await _db.QueryAsync<ResourceItem>(
            "SELECT id, name FROM res_abilities WHERE lang = @Lang AND id >= 1 AND name != '' ORDER BY id",
            new { Lang = langCode }))
            .ToList();

        if (items.Count > 0)
            return Ok(ApiResponse<List<ResourceItem>>.Ok(items));

        // 回退 PKHeX
        var strings = _pkhexStrings.GetStrings(langCode);
        for (int i = 1; i < strings.Ability.Count; i++)
        {
            var name = strings.Ability[i];
            if (!string.IsNullOrEmpty(name))
                items.Add(new ResourceItem { Id = i, Name = name });
        }

        return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
    }

    /// <summary>
    /// 性格列表（DB 优先，PKHeX 回退）
    /// </summary>
    [HttpGet("natures")]
    public async Task<ActionResult<ApiResponse<List<ResourceItem>>>> Natures([FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        var langCode = ResolveLang(lang);
        var items = (await _db.QueryAsync<ResourceItem>(
            "SELECT id, name FROM res_natures WHERE lang = @Lang AND id >= 0 AND name != '' ORDER BY id",
            new { Lang = langCode }))
            .ToList();

        if (items.Count > 0)
            return Ok(ApiResponse<List<ResourceItem>>.Ok(items));

        // 回退 PKHeX
        var strings = _pkhexStrings.GetStrings(langCode);
        for (int i = 0; i < Math.Min(25, strings.Natures.Count); i++)
        {
            var name = strings.Natures[i];
            if (!string.IsNullOrEmpty(name))
                items.Add(new ResourceItem { Id = i, Name = name });
        }

        return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
    }

    /// <summary>
    /// 道具列表（DB 优先，PKHeX 回退）
    /// </summary>
    [HttpGet("items")]
    public async Task<ActionResult<ApiResponse<List<ResourceItem>>>> Items([FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        var langCode = ResolveLang(lang);
        var items = (await _db.QueryAsync<ResourceItem>(
            "SELECT id, name FROM res_items WHERE lang = @Lang AND id >= 0 AND name != '' ORDER BY id",
            new { Lang = langCode }))
            .ToList();

        if (items.Count > 0)
            return Ok(ApiResponse<List<ResourceItem>>.Ok(items));

        // 回退 PKHeX
        var strings = _pkhexStrings.GetStrings(langCode);
        for (int i = 0; i < strings.Item.Count; i++)
        {
            var name = strings.Item[i];
            if (!string.IsNullOrEmpty(name))
                items.Add(new ResourceItem { Id = i, Name = name });
        }

        return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
    }

    /// <summary>
    /// 球种列表（从 res_items 按球种 item ID 派生，PKHeX 回退）
    /// </summary>
    [HttpGet("balls")]
    public async Task<ActionResult<ApiResponse<List<ResourceItem>>>> Balls([FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        // 优先从 DB 派生（res_items 按球种 ID 取值，与 PKHeX GameStrings.balllist 构造逻辑一致）
        var langCode = ResolveLang(lang);
        var ballNames = (await _db.QueryAsync<(int id, string name)>(
            "SELECT id, name FROM res_items WHERE lang = @Lang AND id = ANY(@Ids)",
            new { Lang = langCode, Ids = BallItemIds }))
            .ToDictionary(x => x.id, x => x.name);

        if (ballNames.Count > 0)
        {
            var items = BallItemIds
                .Select((itemId, i) => new ResourceItem { Id = i, Name = ballNames.GetValueOrDefault(itemId, "") })
                .Where(x => !string.IsNullOrEmpty(x.Name))
                .ToList();

            if (items.Count > 0)
                return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
        }

        // 回退 PKHeX
        var strings = _pkhexStrings.GetStrings(langCode);
        var fallback = new List<ResourceItem>();
        if (strings.balllist != null)
        {
            for (int i = 0; i < strings.balllist.Length; i++)
            {
                var name = strings.balllist[i];
                if (!string.IsNullOrEmpty(name))
                    fallback.Add(new ResourceItem { Id = i, Name = name });
            }
        }

        return Ok(ApiResponse<List<ResourceItem>>.Ok(fallback));
    }

    /// <summary>
    /// 游戏版本列表
    /// </summary>
    [HttpGet("games")]
    public ActionResult<ApiResponse<List<ResourceItem>>> Games([FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        // P0 复用：ResourceEngine.GetGameList（原内联逻辑提取，行为不变）
        var games = ResourceEngine.GetGameList(_pkhexStrings, ResolveLang(lang));
        return Ok(ApiResponse<List<ResourceItem>>.Ok(games));
    }

    /// <summary>
    /// 获取 3DS 国家列表（中文，来自 PKHeX 内置数据）
    /// </summary>
    [HttpGet("geo/countries")]
    public ActionResult<ApiResponse<List<ResourceItem>>> GeoCountries([FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();
        return Ok(ApiResponse<List<ResourceItem>>.Ok(_geoDataProvider.GetCountries(lang)));
    }

    /// <summary>
    /// 获取指定国家的地区列表（中文）
    /// </summary>
    [HttpGet("geo/regions/{countryId:int}")]
    public ActionResult<ApiResponse<List<ResourceItem>>> GeoRegions(int countryId, [FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();
        return Ok(ApiResponse<List<ResourceItem>>.Ok(_geoDataProvider.GetRegions(countryId, lang)));
    }

    /// <summary>
    /// 获取指定物种的合法特性列表（带槽位标签，如"激流 (1)"、"激流 (2)"、"湿润之声 (H)"）
    /// </summary>
    [HttpGet("species/{speciesId:int}/abilities")]
    public ActionResult<ApiResponse<List<ResourceItem>>> SpeciesAbilities(int speciesId, [FromQuery] int generation = 7, [FromQuery] int form = 0, [FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        try
        {
            var abilities = ResourceEngine.GetValidAbilities((ushort)speciesId, (byte)Math.Max(0, form), generation);
            var strings = _pkhexStrings.GetStrings(ResolveLang(lang));

            // 槽位标签: 0=特性1, 1=特性2, 2=隐藏特性
            var slotLabels = new[] { " (1)", " (2)", " (H)" };
            // 检测是否有重复名称需要加槽位号
            var names = abilities.Select((id, _) =>
                id > 0 && id < strings.Ability.Count ? strings.Ability[id] : $"Ability {id}"
            ).ToArray();
            var hasDuplicates = names.Distinct().Count() < names.Length;

            var items = new List<ResourceItem>();
            for (int i = 0; i < abilities.Length; i++)
            {
                var abiId = abilities[i];
                var baseName = names[i];
                // 如果有重复名称，始终加槽位后缀；否则只有隐藏特性加(H)
                var label = hasDuplicates
                    ? $"{baseName}{slotLabels[i]}"
                    : i >= 2 ? $"{baseName}{slotLabels[i]}" : baseName;
                items.Add(new ResourceItem { Id = abiId, Name = label, Slot = i });
            }

            return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
        }
        catch
        {
            return Ok(ApiResponse<List<ResourceItem>>.Ok(new List<ResourceItem>()));
        }
    }

    /// <summary>
    /// 获取指定物种在当前世代可学习的招式列表
    /// </summary>
    [HttpGet("species/{speciesId:int}/moves")]
    public ActionResult<ApiResponse<List<ResourceItem>>> SpeciesMoves(int speciesId, [FromQuery] int generation = 7, [FromQuery] int form = 0, [FromQuery] int? gameVersion = null, [FromQuery] string? lang = null)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<List<ResourceItem>>();

        try
        {
            var moveIds = ResourceEngine.GetLearnableMoves((ushort)speciesId, (byte)Math.Max(0, form), generation, gameVersion);
            var strings = _pkhexStrings.GetStrings(ResolveLang(lang));

            var items = new List<ResourceItem>();
            foreach (var moveId in moveIds)
            {
                var name = moveId > 0 && moveId < strings.Move.Count
                    ? strings.Move[moveId] : $"Move {moveId}";
                items.Add(new ResourceItem { Id = moveId, Name = name });
            }

            return Ok(ApiResponse<List<ResourceItem>>.Ok(items));
        }
        catch
        {
            return Ok(ApiResponse<List<ResourceItem>>.Ok(new List<ResourceItem>()));
        }
    }

    /// <summary>
    /// 获取指定物种的经验成长表，用于前端同步 EXP 和等级。
    /// </summary>
    [HttpGet("species/{speciesId:int}/experience")]
    public ActionResult<ApiResponse<object>> SpeciesExperience(int speciesId, [FromQuery] int generation = 7, [FromQuery] int form = 0)
    {
        if (_userContext.UserId == null)
            return UnauthorizedMessage<object>();

        try
        {
            var pi = ResourceEngine.GetPersonalInfo((ushort)speciesId, (byte)Math.Max(0, form), generation);
            var growth = pi.EXPGrowth;
            var table = Experience.GetTable(growth).ToArray();
            return Ok(ApiResponse<object>.Ok(new
            {
                growthRate = growth,
                expTable = table,
            }));
        }
        catch
        {
            return Ok(ApiResponse<object>.Ok(new
            {
                growthRate = 0,
                expTable = Array.Empty<uint>(),
            }));
        }
    }

    // ── 辅助方法（已提取至 Services/ResourceEngine.cs，P0 复用，行为不变）──
    // 原 GetValidAbilities / GetLearnableMoves / GetPersonalInfo / GetRepresentativeVersion /
    // ResolveLearnSourceVersion / NormalizeLearnSourceVersion / GetVersionGeneration / GetEntityContext
    // 已移至 Services/ResourceEngine.cs
}

public class ResourceItem
{
    public int Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public int? Slot { get; set; }
}
