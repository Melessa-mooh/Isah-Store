// Only anonymous stock metrics leave the process. Never execute model text.
export async function explain(items, env, request = fetch) {
  if (!items.length || !env.OPENAI_API_KEY || !env.OPENAI_MODEL) return false
  const metrics = items
    .slice(0, 30)
    .map(({ quantity, criticalThreshold, lowThreshold, targetStock }) => ({
      quantity,
      criticalThreshold,
      lowThreshold,
      targetStock,
    }))
  try {
    const response = await request('https://api.openai.com/v1/responses', {
      method: 'POST',
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + env.OPENAI_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: env.OPENAI_MODEL,
        store: false,
        max_output_tokens: 600,
        instructions:
          'Return a JSON array of one reason code per row in order. Choose EMPTY for zero stock, URGENT at or below critical, LOW otherwise. Choose NO_TARGET instead if targetStock is absent. No additional text.',
        input: JSON.stringify(metrics),
      }),
    })
    if (!response.ok) return false
    const data = await response.json()
    const codes = JSON.parse(
      data.output
        .flatMap((o) => o.content ?? [])
        .find((c) => c.type === 'output_text').text,
    )
    const reasons = {
      EMPTY: 'Sold out. Include in the next purchase.',
      URGENT: 'At the critical level. Prioritize this item.',
      LOW: 'Replenish on the next routine trip.',
      NO_TARGET: 'Set a stock target before ordering.',
    }
    if (
      !Array.isArray(codes) ||
      codes.length !== metrics.length ||
      codes.some((code, i) => {
        const row = metrics[i]
        return (
          code !==
          (row.targetStock == null
            ? 'NO_TARGET'
            : row.quantity === 0
              ? 'EMPTY'
              : row.quantity <= row.criticalThreshold
                ? 'URGENT'
                : 'LOW')
        )
      })
    )
      return false
    codes.forEach((code, i) => {
      items[i].reason = reasons[code] + ' ' + items[i].reason
    })
    return true
  } catch {
    return false
  }
}
