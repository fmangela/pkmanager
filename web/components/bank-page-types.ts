// [P4] 银行列表行类型（bank-table 与页面共享）
export interface BankListRow {
  id: string;
  species: number;
  speciesName: string;
  nickname: string | null;
  level: number;
  natureName: string | null;
  abilityName: string | null;
  generation: number;
  isShiny: boolean;
  isEgg: boolean;
  isValid: boolean;
  updatedAt: Date;
}
