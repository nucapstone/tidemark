/**
 * The part of `gifenc` a reel calls, read from the ES module the package's
 * `module` field names, which Node and Vite both load as one module.
 */
declare module 'gifenc/dist/gifenc.esm.js' {
  interface Encoder {
    bytesView(): Uint8Array
    finish(): void
    writeFrame(index: Uint8Array, width: number, height: number, options?: FrameOptions): void
  }

  interface FrameOptions {
    colorDepth?  : number
    delay?       : number
    dispose?     : number
    palette?     : readonly (readonly number[])[]
    transparent? : boolean
  }

  export function GIFEncoder(): Encoder
}
