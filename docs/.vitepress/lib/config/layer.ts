/**
 * Lays the sheet `code` in the `legacy` cascade layer, its leading `@import`
 * statements staying ahead of the block, each importing into the same layer.
 */
export function legacy(code: string): string {
  const imports = /^(?:\s*@import [^;]+;)*/u.exec(code)![0]
  return `${imports.replaceAll(';', ' layer(legacy);')}\n@layer legacy {\n${code.slice(imports.length)}\n}\n`
}
