// [P4] 组合封装：PKHeX sidecar 的类型化客户端（契约 docs/SIDECAR-API.md，30 端点）
// 服务端专用（Server Actions/Route Handlers 调用）；客户端不直接访问 sidecar
import { env } from "./env";

const SIDECAR = env.SIDECAR_URL;

// ── 统一响应 ──
export interface ApiResponse<T> {
  code: number;
  message: string;
  messageKey?: string | null;
  data?: T | null;
  timestamp: string;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${SIDECAR}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`sidecar ${path} → HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${SIDECAR}${path}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`sidecar ${path} → HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

// ── 通用类型（与 Models/Response snake_case 对应）──
export interface SaveFileDetail {
  boxes: BoxDto[];
  party: BoxSlotDto[];
  filename: string;
  generation: number;
  game_version: number;
  trainer_name: string;
  box_count: number;
  pokemon_count: number;
  // ... 其余字段透传
  [k: string]: unknown;
}
export interface BoxDto {
  box_index: number;
  box_name: string;
  capacity: number;
  slots: BoxSlotDto[];
  [k: string]: unknown;
}
export interface BoxSlotDto {
  slot_index: number;
  is_empty: boolean;
  pokemon?: PokemonDto | null;
  [k: string]: unknown;
}
export interface PokemonDto {
  species: number;
  species_name?: string;
  nickname?: string | null;
  level?: number;
  is_shiny?: boolean;
  [k: string]: unknown;
}
export interface BagDto {
  capability?: { max_item_id?: number; [k: string]: unknown } | null;
  pouches: { type: string; max_count?: number; items: { index: number; count: number; [k: string]: unknown }[] }[];
}
export interface TrainerInfoDto {
  ot?: string;
  tid16?: number;
  sid16?: number;
  money?: number;
  capability?: { [k: string]: unknown } | null;
  [k: string]: unknown;
}
export interface PokedexDto {
  seen_count?: number;
  caught_count?: number;
  total_species?: number;
  has_poke_dex?: boolean;
  entries?: unknown[];
  [k: string]: unknown;
}
export interface GenToolsDto {
  capability?: { [k: string]: unknown } | null;
  [k: string]: unknown;
}
export interface SaveApplyResult {
  data_b64?: string | null;
  dto?: SaveFileDetail | null;
  bag?: BagDto | null;
  trainer?: TrainerInfoDto | null;
  pokedex?: PokedexDto | null;
  gen_tools?: GenToolsDto | null;
}

// ── apply 编辑类型（15 种）──
export type SaveEdit =
  | { type: "swap_boxes"; box_a: number; box_b: number }
  | { type: "sort_boxes"; sort_by: string }
  | { type: "sort_box"; box_index: number; sort_by: string }
  | { type: "write_slot"; box_index: number; slot_index: number; pkm_b64: string }
  | { type: "write_party"; slot_index: number; pkm_b64: string }
  | { type: "clear_slot"; box_index: number; slot_index: number }
  | { type: "get_bag" }
  | { type: "save_bag"; bag: BagDto }
  | { type: "get_trainer" }
  | { type: "save_trainer"; trainer: TrainerInfoDto }
  | { type: "get_pokedex" }
  | { type: "save_pokedex"; pokedex: PokedexDto }
  | { type: "batch_pokedex"; action: "seenAll" | "caughtAll" | "clearAll" }
  | { type: "get_gen_tools" }
  | { type: "save_gen_tools"; gen_tools: GenToolsDto };

// ── 存档 ──
export async function parseSave(dataB64: string, filename: string): Promise<SaveFileDetail> {
  const r = await post<ApiResponse<SaveFileDetail>>("/v1/saves/parse", { data_b64: dataB64, filename });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function applySave(dataB64: string, filename: string, edit: SaveEdit): Promise<SaveApplyResult> {
  const r = await post<ApiResponse<SaveApplyResult>>("/v1/saves/apply", { data_b64: dataB64, filename, edit });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

// ── PKM 运算 ──
export async function parsePkm(pkmB64: string): Promise<PokemonDto> {
  const r = await post<ApiResponse<PokemonDto>>("/v1/pkm/parse", { pkm_b64: pkmB64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function validatePkm(pkmB64: string): Promise<unknown> {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/validate", { pkm_b64: pkmB64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function legalize(request: Record<string, unknown>, trainerSaveDataBase64?: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/legalize", { request, trainer_save_data_base64: trainerSaveDataBase64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function legalizeShowdown(request: Record<string, unknown>, trainerSaveDataBase64?: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/legalize-showdown", { request, trainer_save_data_base64: trainerSaveDataBase64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function parseShowdown(showdownText: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/parse-showdown", { showdown_text: showdownText });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function autoFix(request: Record<string, unknown>, trainerSaveDataBase64?: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/auto-fix", { request, trainer_save_data_base64: trainerSaveDataBase64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function evolutions(pkmB64: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/evolutions", { pkm_data_base64: pkmB64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function evolve(params: {
  pkmB64: string;
  saveB64: string;
  filename: string;
  targetSpecies: number;
  targetForm?: number;
  boxIndex?: number;
  slotIndex?: number;
  isParty?: boolean;
  alsoCreateShedinja?: boolean;
}) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/evolve", {
    pkm_b64: params.pkmB64,
    save_b64: params.saveB64,
    filename: params.filename,
    target_species: params.targetSpecies,
    target_form: params.targetForm ?? 0,
    box_index: params.boxIndex ?? 0,
    slot_index: params.slotIndex ?? 0,
    is_party: params.isParty ?? false,
    also_create_shedinja: params.alsoCreateShedinja ?? false,
  });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function showdownExport(pkmB64: string): Promise<string> {
  const r = await post<ApiResponse<string>>("/v1/pkm/showdown-export", { pkm_b64: pkmB64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

// ── 单只字段级编辑（/v1/pkm/edit；edits 键与 PokemonEditRequest snake_case 对应）──
export interface PkmEditResult {
  pkm_b64?: string;
  pokemon?: PokemonDto;
}
export async function editPkm(pkmB64: string, edits: Record<string, unknown>): Promise<PkmEditResult> {
  const r = await post<ApiResponse<PkmEditResult>>("/v1/pkm/edit", { pkm_b64: pkmB64, edits });
  if (r.code !== 0 || !r.data?.pkm_b64) throw new Error(r.message);
  return r.data;
}

// ── 遭遇库 ──
export async function searchEncounters(request: Record<string, unknown>, saveDataBase64: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/encounters/search", { request, save_data_base64: saveDataBase64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function applyEncounter(request: Record<string, unknown>, saveDataBase64: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/encounters/apply", { request, save_data_base64: saveDataBase64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function generateFromEncounter(request: Record<string, unknown>, saveDataBase64: string) {
  const r = await post<ApiResponse<unknown>>("/v1/pkm/encounters/generate", { request, save_data_base64: saveDataBase64 });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

// ── 银行 ──
export async function bankExtract(saveB64: string, filename: string, boxIndex: number, slotIndex: number) {
  const r = await post<ApiResponse<{ pkm_b64: string; pokemon: PokemonDto }>>("/v1/bank/extract", {
    save_b64: saveB64, filename, box_index: boxIndex, slot_index: slotIndex,
  });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

// ── 配信 ──
export async function wcParse(wcRawB64: string, cardType: string) {
  const r = await post<ApiResponse<unknown>>("/v1/wc/parse", { wc_raw_b64: wcRawB64, card_type: cardType });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function wcInject(params: { saveB64: string; filename: string; wcRawB64: string; cardType: string; gameVersion: string; slot?: number }) {
  const r = await post<ApiResponse<SaveApplyResult>>("/v1/wc/inject", {
    save_b64: params.saveB64, filename: params.filename,
    wc_raw_b64: params.wcRawB64, card_type: params.cardType,
    game_version: params.gameVersion, slot: params.slot,
  });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export interface MysteryGiftSlotDto {
  slot: number;
  card_id: number;
  title: string;
  species_id?: number | null;
  species_name?: string;
  item_id?: number | null;
  card_type: string;
  is_item: boolean;
  is_entity: boolean;
  [k: string]: unknown;
}

export async function wcSlots(dataB64: string, filename: string): Promise<MysteryGiftSlotDto[]> {
  const r = await post<ApiResponse<MysteryGiftSlotDto[]>>("/v1/saves/wc-slots", { data_b64: dataB64, filename });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function wcRemove(dataB64: string, filename: string, slot: number): Promise<SaveApplyResult> {
  const r = await post<ApiResponse<SaveApplyResult>>("/v1/saves/wc-remove", { data_b64: dataB64, filename, slot });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function wcClear(dataB64: string, filename: string): Promise<SaveApplyResult> {
  const r = await post<ApiResponse<SaveApplyResult>>("/v1/saves/wc-clear", { data_b64: dataB64, filename });
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

// ── 模拟器 ──
export async function emuSyncValidate(dataB64: string, filename: string) {
  const r = await post<ApiResponse<{ valid: boolean; generation: number; game_version: number; trainer_name: string; pokemon_count: number }>>(
    "/v1/emu/sync-validate", { data_b64: dataB64, filename },
  );
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

// ── 资源 ──
export async function resourceGames(lang?: string) {
  const r = await get<ApiResponse<unknown[]>>(`/v1/resource/games?lang=${lang ?? ""}`);
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function speciesAbilities(speciesId: number, generation = 7, form = 0, lang?: string) {
  const r = await get<ApiResponse<unknown[]>>(`/v1/resource/species/${speciesId}/abilities?generation=${generation}&form=${form}&lang=${lang ?? ""}`);
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function speciesMoves(speciesId: number, generation = 7, form = 0, gameVersion?: number, lang?: string) {
  const r = await get<ApiResponse<unknown[]>>(`/v1/resource/species/${speciesId}/moves?generation=${generation}&form=${form}&gameVersion=${gameVersion ?? ""}&lang=${lang ?? ""}`);
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function speciesExperience(speciesId: number, generation = 7, form = 0) {
  const r = await get<ApiResponse<{ growth_rate: number; exp_table: number[] }>>(`/v1/resource/species/${speciesId}/experience?generation=${generation}&form=${form}`);
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}

export async function geoCountries(lang?: string) {
  const r = await get<ApiResponse<unknown[]>>(`/v1/resource/geo/countries?lang=${lang ?? ""}`);
  if (r.code !== 0 || !r.data) throw new Error(r.message);
  return r.data;
}
