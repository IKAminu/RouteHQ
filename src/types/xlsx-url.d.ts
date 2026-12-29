declare module 'https://esm.sh/xlsx@0.18.5' {
  export function read(data: ArrayBuffer, options: { type: 'array'; cellDates?: boolean }): {
    SheetNames: string[]
    Sheets: Record<string, unknown>
  }

  export const utils: {
    sheet_to_json(
      sheet: unknown,
      options: { header: 1; defval: string; raw: boolean },
    ): unknown[][]
  }
}
