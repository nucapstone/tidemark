import { once }   from 'node:events'
import { Worker } from 'node:worker_threads'

import { describe, expect, it, vi } from 'vitest'

import WorkerErrors from '../../../docs/.vitepress/lib/config/workers.ts'

/**
 * Starts a worker thread that throws `message` as it loads, and waits for the
 * error it ends on.
 */
async function failing(message: string): Promise<void> {
  await once(new Worker(`throw new RangeError(${JSON.stringify(message)})`, { eval: true }), 'error')
}

describe('WorkerErrors', () => {
  it('logs the error each worker thread ends on until the run closes', async () => {
    const closes: (() => void)[] = []
    const error                  = vi.fn<(...messages: unknown[]) => void>()

    new WorkerErrors().onInit({ logger: { error }, onClose: close => { closes.push(close) } })
    await failing('out of room')

    expect(error).toHaveBeenCalledExactlyOnceWith(
      'A worker thread running the tests ended on this error:',
      expect.objectContaining({ message: 'out of room', name: 'RangeError' })
    )

    for (const close of closes) close()
    await failing('after the run')

    expect(error).toHaveBeenCalledOnce()
  })
})
