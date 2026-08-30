using System.Collections.Concurrent;
using PKHeX.Core;
using PkManager.Server.Controllers; // ResourceItem（定义于 ResourceController.cs 文件，同命名空间）
using PkManager.Server.Helpers;

namespace PkManager.Server.Services;

/// <summary>
/// 资源引擎核心（纯 PKHeX 数据查表，无 DB/HTTP 依赖）。
/// 从 ResourceController 提取（docs/SIDECAR-EXTRACTION.md §2.6 归属），供 sidecar 复用。
/// 控制器委托至此，行为不变。
/// </summary>
public static class ResourceEngine
{
    private static readonly ConcurrentDictionary<(ushort Species, byte Form, byte Gen), int[]> _abilityCache = new();
    private static readonly ConcurrentDictionary<(ushort Species, byte Form, byte Gen, GameVersion Version), int[]> _learnsetCache = new();

    public static int[] GetValidAbilities(ushort species, byte form, int generation)
    {
        var gen = (byte)Math.Clamp(generation, 1, 9);
        var key = (species, form, gen);
        if (_abilityCache.TryGetValue(key, out var cached))
            return cached;

        try
        {
            var pi = GetPersonalInfo(species, form, generation);
            var count = pi.AbilityCount;
            var abilities = new int[count];
            for (int i = 0; i < count; i++)
                abilities[i] = pi.GetAbilityAtIndex(i);

            _abilityCache[key] = abilities;
            return abilities;
        }
        catch
        {
            return new[] { 0 };
        }
    }

    public static int[] GetLearnableMoves(ushort species, byte form, int generation, int? gameVersion)
    {
        var gen = (byte)Math.Clamp(generation, 1, 9);
        var version = ResolveLearnSourceVersion(generation, gameVersion);
        var key = (species, form, gen, version);
        if (_learnsetCache.TryGetValue(key, out var cached))
            return cached;

        try
        {
            var learnSource = GameData.GetLearnSource(version);
            var moveSet = new HashSet<int>();

            foreach (var move in learnSource.GetLearnset(species, form).GetAllMoves())
                if (move > 0)
                    moveSet.Add(move);

            foreach (var move in learnSource.GetEggMoves(species, form))
                if (move > 0)
                    moveSet.Add(move);

            var blank = EntityBlank.GetBlank((byte)Math.Clamp(generation, 1, 9));
            blank.Species = species;
            blank.Form = form;
            blank.CurrentLevel = 100;
            blank.Version = version;

            var flags = new bool[Math.Max(1001, blank.MaxMoveID + 1)];
            var evo = new EvoCriteria
            {
                Species = species,
                Form = form,
                LevelMin = 1,
                LevelMax = 100,
                LevelUpRequired = 0,
                Method = EvolutionType.None,
            };
            learnSource.GetAllMoves(flags, blank, evo, MoveSourceType.All);
            for (int i = 1; i < flags.Length; i++)
            {
                if (flags[i])
                    moveSet.Add(i);
            }

            var result = moveSet.OrderBy(x => x).ToArray();
            _learnsetCache[key] = result;
            return result;
        }
        catch
        {
            return Array.Empty<int>();
        }
    }

    public static PersonalInfo GetPersonalInfo(ushort species, byte form, int generation) => generation switch
    {
        <= 1 => PersonalTable.Y.GetFormEntry(species, form),
        2 => PersonalTable.C.GetFormEntry(species, form),
        3 => PersonalTable.E.GetFormEntry(species, form),
        4 => PersonalTable.HGSS.GetFormEntry(species, form),
        5 => PersonalTable.B2W2.GetFormEntry(species, form),
        6 => PersonalTable.AO.GetFormEntry(species, form),
        7 => PersonalTable.USUM.GetFormEntry(species, form),
        8 => PersonalTable.SWSH.GetFormEntry(species, form),
        9 => PersonalTable.SV.GetFormEntry(species, form),
        _ => PersonalTable.USUM.GetFormEntry(species, form),
    };

    public static (int GrowthRate, uint[] ExpTable) GetExperienceTable(ushort species, byte form, int generation)
    {
        var pi = GetPersonalInfo(species, form, generation);
        var growth = pi.EXPGrowth;
        var table = Experience.GetTable(growth).ToArray();
        return (growth, table);
    }

    /// <summary>游戏版本列表（PKHeX gamelist，含 Gen8-9 识别用 ID）</summary>
    public static List<ResourceItem> GetGameList(IPkhexStringProvider pkhexStrings, string? lang)
    {
        var strings = pkhexStrings.GetStrings(lang);
        var gameVersions = new[]
        {
            0, 1, 2, 3, 4, 5, 7, 8, 10, 11, 12,
            20, 21, 22, 23, 24, 25, 26, 27, 30, 31, 32, 33,
        };
        return gameVersions
            .Select(id => new ResourceItem
            {
                Id = id,
                Name = id >= 0 && id < strings.gamelist.Length && !string.IsNullOrWhiteSpace(strings.gamelist[id])
                    ? strings.gamelist[id]
                    : id == 0 ? "Unknown" : $"Version {id}",
            })
            .ToList();
    }

    private static GameVersion GetRepresentativeVersion(int generation) => generation switch
    {
        <= 1 => GameVersion.YW,
        2 => GameVersion.C,
        3 => GameVersion.E,
        4 => GameVersion.HGSS,
        5 => GameVersion.B2W2,
        6 => GameVersion.ORAS,
        7 => GameVersion.USUM,
        8 => GameVersion.SWSH,
        9 => GameVersion.SV,
        _ => GameVersion.USUM,
    };

    private static GameVersion ResolveLearnSourceVersion(int generation, int? gameVersion)
    {
        if (!gameVersion.HasValue)
            return GetRepresentativeVersion(generation);

        var version = NormalizeLearnSourceVersion((GameVersion)gameVersion.Value);
        return GetVersionGeneration(version) == Math.Clamp(generation, 1, 9)
            ? version
            : GetRepresentativeVersion(generation);
    }

    private static GameVersion NormalizeLearnSourceVersion(GameVersion version) => version switch
    {
        GameVersion.RD or GameVersion.GN or GameVersion.BU => GameVersion.RB,
        GameVersion.GD or GameVersion.SI => GameVersion.GS,
        GameVersion.S or GameVersion.R => GameVersion.RS,
        GameVersion.FR or GameVersion.LG => GameVersion.FRLG,
        GameVersion.D or GameVersion.P => GameVersion.DP,
        GameVersion.HG or GameVersion.SS => GameVersion.HGSS,
        GameVersion.W or GameVersion.B => GameVersion.BW,
        GameVersion.W2 or GameVersion.B2 => GameVersion.B2W2,
        GameVersion.X or GameVersion.Y => GameVersion.XY,
        GameVersion.OR or GameVersion.AS => GameVersion.ORAS,
        GameVersion.SN or GameVersion.MN => GameVersion.SM,
        GameVersion.US or GameVersion.UM => GameVersion.USUM,
        GameVersion.GP or GameVersion.GE => GameVersion.GG,
        GameVersion.SW or GameVersion.SH => GameVersion.SWSH,
        GameVersion.BD or GameVersion.SP => GameVersion.BDSP,
        GameVersion.SL or GameVersion.VL => GameVersion.SV,
        _ => version,
    };

    private static int GetVersionGeneration(GameVersion version) => version switch
    {
        GameVersion.RD or GameVersion.GN or GameVersion.BU or GameVersion.YW
            or GameVersion.RB or GameVersion.RBY or GameVersion.Gen1 => 1,
        GameVersion.GD or GameVersion.SI or GameVersion.C
            or GameVersion.GS or GameVersion.GSC or GameVersion.Gen2 => 2,
        GameVersion.S or GameVersion.R or GameVersion.E or GameVersion.FR or GameVersion.LG
            or GameVersion.RS or GameVersion.RSE or GameVersion.FRLG or GameVersion.RSBOX
            or GameVersion.COLO or GameVersion.XD or GameVersion.CXD or GameVersion.BATREV
            or GameVersion.Gen3 => 3,
        GameVersion.D or GameVersion.P or GameVersion.Pt or GameVersion.HG or GameVersion.SS
            or GameVersion.DP or GameVersion.DPPt or GameVersion.HGSS or GameVersion.Gen4 => 4,
        GameVersion.W or GameVersion.B or GameVersion.W2 or GameVersion.B2
            or GameVersion.BW or GameVersion.B2W2 or GameVersion.Gen5 => 5,
        GameVersion.X or GameVersion.Y or GameVersion.OR or GameVersion.AS
            or GameVersion.XY or GameVersion.ORASDEMO or GameVersion.ORAS or GameVersion.Gen6 => 6,
        GameVersion.SN or GameVersion.MN or GameVersion.US or GameVersion.UM
            or GameVersion.SM or GameVersion.USUM or GameVersion.GO
            or GameVersion.GP or GameVersion.GE or GameVersion.GG
            or GameVersion.Gen7 or GameVersion.Gen7b => 7,
        GameVersion.SW or GameVersion.SH or GameVersion.SWSH
            or GameVersion.PLA or GameVersion.BD or GameVersion.SP or GameVersion.BDSP
            or GameVersion.Gen8 => 8,
        GameVersion.SL or GameVersion.VL or GameVersion.SV
            or GameVersion.ZA or GameVersion.CP or GameVersion.Gen9 => 9,
        _ => 0,
    };

    public static EntityContext GetEntityContext(int generation) => generation switch
    {
        1 => EntityContext.Gen1,
        2 => EntityContext.Gen2,
        3 => EntityContext.Gen3,
        4 => EntityContext.Gen4,
        5 => EntityContext.Gen5,
        6 => EntityContext.Gen6,
        7 => EntityContext.Gen7,
        8 => EntityContext.Gen8,
        _ => EntityContext.Gen9,
    };
}
