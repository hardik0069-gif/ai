/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web'

type RequestMessage = { kind: 'init'; modelUrl: string } | { kind: 'frame'; id: number; bitmap: ImageBitmap }
type Detection = { x: number; y: number; width: number; height: number; score: number }
const context: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope
let session: ort.InferenceSession | null = null
let canvas: OffscreenCanvas | null = null

context.onmessage = async (event: MessageEvent<RequestMessage>) => {
  const message = event.data
  if (message.kind === 'init') {
    try {
      ort.env.wasm.numThreads = Math.max(1, Math.min(4, context.navigator.hardwareConcurrency || 2))
      session = await ort.InferenceSession.create(message.modelUrl, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
      canvas = new OffscreenCanvas(640, 480)
      context.postMessage({ kind: 'ready' })
    } catch (cause) { context.postMessage({ kind: 'error', message: cause instanceof Error ? cause.message : 'YOLO model could not load.' }) }
    return
  }
  if (!session || !canvas) { message.bitmap.close(); return }
  try {
    const bitmap = message.bitmap
    const canvasContext = canvas.getContext('2d', { willReadFrequently: true })
    if (!canvasContext) throw new Error('Worker canvas is unavailable.')
    canvasContext.drawImage(bitmap, 0, 0, 640, 480)
    bitmap.close()
    const image = canvasContext.getImageData(0, 0, 640, 480).data
    const input = new Float32Array(1 * 3 * 480 * 640)
    const plane = 480 * 640
    for (let pixel = 0; pixel < plane; pixel += 1) {
      const source = pixel * 4
      input[pixel] = image[source] / 255
      input[plane + pixel] = image[source + 1] / 255
      input[plane * 2 + pixel] = image[source + 2] / 255
    }
    const result = await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, 480, 640]) })
    const output = result[session.outputNames[0]] as ort.Tensor
    const values = output.data as Float32Array
    const positions = output.dims[2] ?? 0
    const detections: Detection[] = []
    for (let i = 0; i < positions; i += 1) {
      const score = values[67 * positions + i]
      if (score < 0.58) continue
      const centerX = values[i]
      const centerY = values[positions + i]
      const width = values[positions * 2 + i]
      const height = values[positions * 3 + i]
      if (![centerX, centerY, width, height].every(Number.isFinite) || width <= 0 || height <= 0) continue
      detections.push({ x: centerX - width / 2, y: centerY - height / 2, width, height, score })
    }
    detections.sort((a, b) => b.score - a.score)
    const kept: Detection[] = []
    for (const detection of detections) {
      const overlaps = kept.some((box) => {
        const left = Math.max(box.x, detection.x); const top = Math.max(box.y, detection.y)
        const right = Math.min(box.x + box.width, detection.x + detection.width)
        const bottom = Math.min(box.y + box.height, detection.y + detection.height)
        const intersection = Math.max(0, right - left) * Math.max(0, bottom - top)
        return intersection / (box.width * box.height + detection.width * detection.height - intersection + 1e-6) > 0.45
      })
      if (!overlaps) kept.push(detection)
      if (kept.length >= 8) break
    }
    context.postMessage({ kind: 'result', id: message.id, detections: kept })
  } catch (cause) {
    message.bitmap.close()
    context.postMessage({ kind: 'error', message: cause instanceof Error ? cause.message : 'YOLO inference failed.' })
  }
}

export {}
