type Reply = { id: number; error?: { message: string }; result: unknown }

async function channel(socket: WebSocket) {
  const pending = new Map<number, ReturnType<typeof Promise.withResolvers<unknown>>>()
  let sequence = 0
  const opened = Promise.withResolvers<void>()
  socket.addEventListener('open', () => {
    opened.resolve()
  })
  socket.addEventListener('error', () => {
    opened.reject(new Error('Cannot connect to Chrome'))
  })
  socket.addEventListener('close', () => {
    for (const request of pending.values()) request.reject(new Error('Chrome disconnected'))
    pending.clear()
  })
  socket.addEventListener('message', event => {
    const { error, id, result } = JSON.parse(String(event.data)) as Reply
    const request = pending.get(id)
    if (error) request?.reject(new Error(error.message))
    else request?.resolve(result)
    pending.delete(id)
  })
  await opened.promise

  return async function send<T = void>(method: string, params: object = {}, sessionId?: string): Promise<T> {
    if (socket.readyState !== WebSocket.OPEN) throw new Error(`Chrome disconnected during ${method}`)
    const id = ++sequence
    const request = Promise.withResolvers<unknown>()
    pending.set(id, request)
    const deadline = AbortSignal.timeout(15_000)
    const timeout = () => {
      request.reject(new Error(`${method} timed out`))
    }
    deadline.addEventListener('abort', timeout)
    try {
      socket.send(JSON.stringify({ id, method, params, sessionId }))
      return (await request.promise) as T
    } finally {
      deadline.removeEventListener('abort', timeout)
      pending.delete(id)
    }
  }
}

/** Close the isolated browser context on disconnect, even if the worker exits. */
export async function connect(url: string) {
  const socket = new WebSocket(url)
  try {
    const send = await channel(socket)
    const { browserContextId } = await send<{ browserContextId: string }>('Target.createBrowserContext', {
      disposeOnDetach: true,
      proxyBypassList: '127.0.0.1',
      proxyServer: 'http://127.0.0.1:0'
    })
    const { targetId } = await send<{ targetId: string }>('Target.createTarget', {
      browserContextId,
      url: 'about:blank'
    })
    const { sessionId } = await send<{ sessionId: string }>('Target.attachToTarget', { flatten: true, targetId })
    return {
      close: () => {
        socket.close()
      },
      command: <T = void>(method: string, params?: object) => send<T>(method, params, sessionId)
    }
  } catch (error) {
    socket.close()
    throw error
  }
}
