import type { connect } from './cdp.ts'

type Command = Awaited<ReturnType<typeof connect>>['command']
type Size = { height: number; width: number }
type Result<T> = { exceptionDetails?: { exception?: { description: string }; text: string }; result: { value: T } }
type Point = { x: number; y: number }
export type Locator = ReturnType<Page['locator']>
const keys = {
  ArrowDown: { key: 'ArrowDown', windowsVirtualKeyCode: 40, text: '' },
  ArrowLeft: { key: 'ArrowLeft', windowsVirtualKeyCode: 37, text: '' },
  ArrowRight: { key: 'ArrowRight', windowsVirtualKeyCode: 39, text: '' },
  ArrowUp: { key: 'ArrowUp', windowsVirtualKeyCode: 38, text: '' },
  BracketRight: { key: ']', windowsVirtualKeyCode: 221, text: ']' },
  Digit2: { key: '2', windowsVirtualKeyCode: 50, text: '2' },
  Digit3: { key: '3', windowsVirtualKeyCode: 51, text: '3' },
  End: { key: 'End', windowsVirtualKeyCode: 35, text: '' },
  Home: { key: 'Home', windowsVirtualKeyCode: 36, text: '' },
  KeyM: { key: 'm', windowsVirtualKeyCode: 77, text: 'm' },
  KeyT: { key: 't', windowsVirtualKeyCode: 84, text: 't' },
  PageDown: { key: 'PageDown', windowsVirtualKeyCode: 34, text: '' },
  PageUp: { key: 'PageUp', windowsVirtualKeyCode: 33, text: '' },
  Enter: { key: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Escape: { key: 'Escape', windowsVirtualKeyCode: 27, text: '' },
  Space: { key: ' ', windowsVirtualKeyCode: 32, text: ' ' },
  Tab: { key: 'Tab', windowsVirtualKeyCode: 9, text: '' }
}

function intersection(node: HTMLElement) {
  return new Promise<number>(done => {
    const observer = new IntersectionObserver(entries => {
      observer.disconnect()
      done(entries[0]!.intersectionRatio)
    })
    observer.observe(node)
  })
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

  async press(code: keyof typeof keys, shift = false) {
    const { key, windowsVirtualKeyCode, text } = keys[code]
    await this.command('Input.dispatchKeyEvent', {
      code,
      key,
      modifiers: shift ? 8 : 0,
      text,
      type: text ? 'keyDown' : 'rawKeyDown',
      windowsVirtualKeyCode
    })
    await this.command('Input.dispatchKeyEvent', {
      code,
      key,
      modifiers: shift ? 8 : 0,
      type: 'keyUp',
      windowsVirtualKeyCode
    })
  }

  async clickAt(point: Point) {
    await this.command('Input.dispatchMouseEvent', { ...point, type: 'mouseMoved' })
    const mouse = { ...point, button: 'left', clickCount: 1 }
    await this.command('Input.dispatchMouseEvent', { ...mouse, type: 'mousePressed' })
    await this.command('Input.dispatchMouseEvent', { ...mouse, type: 'mouseReleased' })
  }

  /** Leave the button down so a test can inspect the preview before release. */
  async drag(from: Point, to: Point, steps = 8) {
    await this.command('Input.dispatchMouseEvent', { ...from, type: 'mouseMoved' })
    await this.command('Input.dispatchMouseEvent', {
      ...from,
      type: 'mousePressed',
      button: 'left',
      buttons: 1,
      clickCount: 1
    })
    const move = (step: number) =>
      this.command('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        button: 'left',
        buttons: 1,
        x: from.x + ((to.x - from.x) * step) / steps,
        y: from.y + ((to.y - from.y) * step) / steps
      })
    // Each pointer move must finish before the next one starts.
    let moved = move(1)
    for (let step = 2; step <= steps; step++) moved = moved.then(() => move(step))
    await moved
    return () =>
      this.command('Input.dispatchMouseEvent', { ...to, type: 'mouseReleased', button: 'left', clickCount: 1 })
  }

  locator(selector: string, index = 0) {
    const all = `Array.from(document.querySelectorAll(${JSON.stringify(selector)}))`
    const element = `${all}[${index}]`
    const read = <T, A = undefined>(fn: (node: HTMLElement, arg: A) => T, arg?: A) =>
      this.script<Awaited<T>>(`(${fn.toString()})(${element}, ${JSON.stringify(arg) ?? 'undefined'})`)
    const evaluateAll = <T>(fn: (nodes: Element[]) => T) => this.script<Awaited<T>>(`(${fn.toString()})(${all})`)

    const scroll = () =>
      read(node => {
        node.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      })
    const center = async () => {
      await scroll()
      return read(node => {
        // A wrapped inline element has one box per line, and the middle of their union can miss it.
        const { x, y, width, height } = node.getClientRects()[0] ?? node.getBoundingClientRect()
        return { x: x + width / 2, y: y + height / 2 }
      })
    }

    return {
      attribute: (name: string) =>
        this.script<string | null>(`${element}?.getAttribute(${JSON.stringify(name)}) ?? null`),
      boundingBox: () => read(node => node.getBoundingClientRect().toJSON() as Point & Size),
      center,
      click: async () => this.clickAt(await center()),
      count: () => this.script<number>(`${all}.length`),
      css: (name: string) =>
        this.script<string>(`getComputedStyle(${element}).getPropertyValue(${JSON.stringify(name)})`),
      evaluate: read,
      evaluateAll,
      focus: () => read(node => node.focus()),
      focused: () => read(node => document.activeElement === node),
      hover: async () => this.command('Input.dispatchMouseEvent', { ...(await center()), type: 'mouseMoved' }),
      intersection: () => read(intersection),
      scroll,
      tap: async () => {
        await this.command('Input.dispatchTouchEvent', { touchPoints: [await center()], type: 'touchStart' })
        await this.command('Input.dispatchTouchEvent', { touchPoints: [], type: 'touchEnd' })
      },
      text: () => read(node => node.textContent?.trim()),
      visible: () => read(node => node?.checkVisibility({ visibilityProperty: true }) ?? false)
    }
  }
}
