import type { connect } from './cdp.ts'

type Command = Awaited<ReturnType<typeof connect>>['command']
type Size = { height: number; width: number }
type Result<T> = { exceptionDetails?: { exception?: { description: string }; text: string }; result: { value: T } }
type Point = { x: number; y: number }
const keys = {
  Enter: { key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { key: 'Escape', windowsVirtualKeyCode: 27, text: '' },
  Space: { key: ' ', windowsVirtualKeyCode: 32, text: ' ' },
  Tab: { key: 'Tab', windowsVirtualKeyCode: 9, text: '' }
}

export class Page {
  readonly command: Command

  constructor(command: Command) {
    this.command = command
  }

  async script<T>(expression: string) {
    const { exceptionDetails, result } = await this.command<Result<T>>('Runtime.evaluate', {
      awaitPromise: true,
      expression,
      returnByValue: true
    })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text)
    return result.value
  }

  evaluate<T, A = undefined>(read: (arg: A) => T, arg?: A) {
    return this.script<Awaited<T>>(`(${read.toString()})(${JSON.stringify(arg) ?? ''})`)
  }

  async addInitScript<A = undefined>(run: (arg: A) => void, arg?: A) {
    await this.command('Page.addScriptToEvaluateOnNewDocument', {
      source: `(${run.toString()})(${JSON.stringify(arg) ?? ''})`
    })
  }

  async setViewportSize(size: Size, mobile = false) {
    await this.command('Emulation.setDeviceMetricsOverride', { ...size, deviceScaleFactor: 1, mobile })
  }

  async emulateMedia(colorScheme: string, reducedMotion = 'reduce') {
    await this.command('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-color-scheme', value: colorScheme },
        { name: 'prefers-reduced-motion', value: reducedMotion }
      ]
    })
  }

  async press(code: keyof typeof keys) {
    const { key, windowsVirtualKeyCode, text } = keys[code]
    await this.command('Input.dispatchKeyEvent', {
      code,
      key,
      text,
      type: text ? 'keyDown' : 'rawKeyDown',
      windowsVirtualKeyCode
    })
    await this.command('Input.dispatchKeyEvent', { code, key, type: 'keyUp', windowsVirtualKeyCode })
  }

  async clickAt(point: Point) {
    await this.command('Input.dispatchMouseEvent', { ...point, type: 'mouseMoved' })
    const mouse = { ...point, button: 'left', clickCount: 1 }
    await this.command('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed' })
    await this.command('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' })
  }

  locator(selector: string, index = 0) {
    const all = `Array.from(document.querySelectorAll(${JSON.stringify(selector)}))`
    const element = `${all}[${index}]`
    const read = <T>(fn: (node: HTMLElement) => T) => this.script<Awaited<T>>(`(${fn.toString()})(${element})`)
    const evaluateAll = <T>(fn: (nodes: Element[]) => T) => this.script<Awaited<T>>(`(${fn.toString()})(${all})`)

    const center = async () => {
      await read(node => {
        node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      })
      return read(node => {
        const { x, y, width, height } = node.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2 }
      })
    }

    return {
      attribute: (name: string) =>
        this.script<string | null>(`${element}?.getAttribute(${JSON.stringify(name)}) ?? null`),
      boundingBox: () => read(node => node.getBoundingClientRect().toJSON() as Point & Size),
      click: async () => this.clickAt(await center()),
      count: () => this.script<number>(`${all}.length`),
      css: (name: string) =>
        this.script<string>(`getComputedStyle(${element}).getPropertyValue(${JSON.stringify(name)})`),
      evaluate: read,
      evaluateAll,
      focused: () => read(node => document.activeElement === node),
      hover: async () => this.command('Input.dispatchMouseEvent', { ...(await center()), type: 'mouseMoved' }),
      intersection: () =>
        read(
          node =>
            new Promise<number>(done => {
              const observer = new IntersectionObserver(entries => {
                observer.disconnect()
                done(entries[0]!.intersectionRatio)
              })
              observer.observe(node)
            })
        ),
      tap: async () => {
        await this.command('Input.dispatchTouchEvent', { touchPoints: [await center()], type: 'touchStart' })
        await this.command('Input.dispatchTouchEvent', { touchPoints: [], type: 'touchEnd' })
      },
      text: () => read(node => node.textContent?.trim()),
      visible: () => read(node => node?.checkVisibility({ visibilityProperty: true }) ?? false)
    }
  }
}
