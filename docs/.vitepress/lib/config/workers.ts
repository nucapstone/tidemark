import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import type { Worker }           from 'node:worker_threads'

/**
 * The parts of a Vitest run the report reads, which the run's `Vitest`
 * instance carries.
 */
interface Run {
  logger  : { error: (...messages: unknown[]) => void }
  onClose : (close: () => void) => void
}

/**
 * The channel Node publishes each new worker thread on, as `{ worker }`.
 */
const CHANNEL = 'worker_threads'

/**
 * The report Vitest runs beside its own, loading it from this file's path. It
 * writes to the run's log the error each worker thread ends on, such as
 * `ERR_WORKER_OUT_OF_MEMORY`, since Vitest's pool drops that error and logs
 * only the exit code and the test file the worker was running.
 */
export default class WorkerErrors {
  onInit(run: Run): void {
    const watch = (message: unknown): void => {
      (message as { worker: Worker }).worker.on('error', error => {
        run.logger.error('A worker thread running the tests ended on this error:', error)
      })
    }
    subscribe(CHANNEL, watch)
    run.onClose(() => { unsubscribe(CHANNEL, watch) })
  }
}
