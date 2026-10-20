interface IpcStateSource {
  on: (channel: string, listener: (event: unknown, payload: unknown) => void) => unknown
}

/** Keep state from the first preload tick, even before React subscribes. This is
 * deliberately separate from event subscriptions: video commands must not replay. */
export function subscribeLatest<T>(source: IpcStateSource, channel: string, beforeNotify?: () => void): {
  subscribe: (callback: (payload: T) => void) => () => void
  clear: () => void
} {
  let latest: { payload: T } | undefined
  // Each subscription has its own identity, including two uses of the same callback.
  const subscribers = new Set<{ callback: (payload: T) => void }>()
  source.on(channel, (_event, payload) => {
    beforeNotify?.()
    const value = payload as T
    latest = { payload: value }
    for (const subscriber of [...subscribers]) {
      if (subscribers.has(subscriber)) subscriber.callback(value)
    }
  })

  return {
    subscribe(callback) {
      const subscriber = { callback }
      subscribers.add(subscriber)
      try {
        if (latest) callback(latest.payload)
      } catch (error) {
        subscribers.delete(subscriber)
        throw error
      }
      return () => { subscribers.delete(subscriber) }
    },
    clear() { latest = undefined }
  }
}
