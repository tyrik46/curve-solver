import { useRef, useState, useEffect, useCallback } from 'react'
import { parse } from 'mathjs'

const X_MIN = -5
const X_MAX = 5
const Y_MIN = -5
const Y_MAX = 5
const CANVAS_SIZE = 560
const SLOPE_SEGMENT = 0.22
const RK4_STEP = 0.02
const MAX_STEPS = 800
const GRID_STEP = 0.5

function mathToPixel(x, y) {
  const px = ((x - X_MIN) / (X_MAX - X_MIN)) * CANVAS_SIZE
  const py = ((Y_MAX - y) / (Y_MAX - Y_MIN)) * CANVAS_SIZE
  return [px, py]
}

function pixelToMath(px, py) {
  const x = X_MIN + (px / CANVAS_SIZE) * (X_MAX - X_MIN)
  const y = Y_MAX - (py / CANVAS_SIZE) * (Y_MAX - Y_MIN)
  return [x, y]
}

function compileFn(exprStr) {
  try {
    const node = parse(exprStr)
    const fn = node.compile()
    return (x, y) => {
      try {
        return fn.evaluate({ x, y })
      } catch {
        return NaN
      }
    }
  } catch {
    return null
  }
}

function rk4Step(f, x, y, h) {
  const k1 = f(x, y)
  const k2 = f(x + h / 2, y + (h / 2) * k1)
  const k3 = f(x + h / 2, y + (h / 2) * k2)
  const k4 = f(x + h, y + h * k3)
  const yNew = y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4)
  return [x + h, yNew]
}

function integrateForward(f, x0, y0) {
  const points = [[x0, y0]]
  let x = x0
  let y = y0
  for (let i = 0; i < MAX_STEPS; i++) {
    const [xNext, yNext] = rk4Step(f, x, y, RK4_STEP)
    if (xNext > X_MAX || yNext < Y_MIN || yNext > Y_MAX) break
    x = xNext
    y = yNext
    points.push([x, y])
  }
  return points
}

function integrateBackward(f, x0, y0) {
  const points = [[x0, y0]]
  let x = x0
  let y = y0
  for (let i = 0; i < MAX_STEPS; i++) {
    const [xNext, yNext] = rk4Step(f, x, y, -RK4_STEP)
    if (xNext < X_MIN || yNext < Y_MIN || yNext > Y_MAX) break
    x = xNext
    y = yNext
    points.push([x, y])
  }
  return points
}

export default function App() {
  const canvasRef = useRef(null)
  const [expr, setExpr] = useState('x - y')
  const [error, setError] = useState('')
  const [curves, setCurves] = useState([])
  const [curveProgress, setCurveProgress] = useState({})
  const animRef = useRef(null)

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    const dpr = window.devicePixelRatio || 1
    canvas.width = CANVAS_SIZE * dpr
    canvas.height = CANVAS_SIZE * dpr
    canvas.style.width = `${CANVAS_SIZE}px`
    canvas.style.height = `${CANVAS_SIZE}px`
    ctx.scale(dpr, dpr)

    const [ox, oy] = mathToPixel(0, 0)

    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

    ctx.strokeStyle = '#334155'
    ctx.lineWidth = 0.6
    ctx.beginPath()
    for (let g = X_MIN; g <= X_MAX; g += 1) {
      const [px] = mathToPixel(g, 0)
      ctx.moveTo(px, 0)
      ctx.lineTo(px, CANVAS_SIZE)
    }
    for (let g = Y_MIN; g <= Y_MAX; g += 1) {
      const [, py] = mathToPixel(0, g)
      ctx.moveTo(0, py)
      ctx.lineTo(CANVAS_SIZE, py)
    }
    ctx.stroke()

    ctx.strokeStyle = '#64748b'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(ox, 0)
    ctx.lineTo(ox, CANVAS_SIZE)
    ctx.moveTo(0, oy)
    ctx.lineTo(CANVAS_SIZE, oy)
    ctx.stroke()

    const f = compileFn(expr)
    if (f) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.6)'
      ctx.lineWidth = 0.8
      for (let x = X_MIN; x <= X_MAX; x += GRID_STEP) {
        for (let y = Y_MIN; y <= Y_MAX; y += GRID_STEP) {
          const slope = f(x, y)
          if (!Number.isFinite(slope) || Math.abs(slope) > 20) continue
          const half = SLOPE_SEGMENT / 2
          const dx = half / Math.sqrt(1 + slope * slope)
          const dy = half * slope / Math.sqrt(1 + slope * slope)
          const [x1, y1] = mathToPixel(x - dx, y - dy)
          const [x2, y2] = mathToPixel(x + dx, y + dy)
          ctx.beginPath()
          ctx.moveTo(x1, y1)
          ctx.lineTo(x2, y2)
          ctx.stroke()
        }
      }
    }

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    curves.forEach((curve, idx) => {
      const progress = curveProgress[idx] ?? 0
      if (progress <= 0 || !curve.points.length) return
      const n = Math.max(1, Math.floor(progress * curve.points.length))
      const pts = curve.points.slice(0, n)
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 2.8
      ctx.shadowColor = '#38bdf8'
      ctx.shadowBlur = 6
      ctx.beginPath()
      const [p0x, p0y] = mathToPixel(pts[0][0], pts[0][1])
      ctx.moveTo(p0x, p0y)
      for (let i = 1; i < pts.length; i++) {
        const [px, py] = mathToPixel(pts[i][0], pts[i][1])
        ctx.lineTo(px, py)
      }
      ctx.stroke()
      ctx.shadowBlur = 0
    })

    ctx.fillStyle = '#f8fafc'
    ctx.font = '11px system-ui'
    ctx.fillText('x', CANVAS_SIZE - 14, oy - 6)
    ctx.fillText('y', ox + 6, 14)
  }, [expr, curves, curveProgress])

  useEffect(() => {
    draw()
  }, [draw])

  useEffect(() => {
    let rafId
    const tick = () => {
      setCurveProgress((prev) => {
        const next = { ...prev }
        let any = false
        curves.forEach((_, i) => {
          const p = prev[i] ?? 0
          if (p < 1) {
            next[i] = Math.min(1, p + 0.032)
            any = true
          }
        })
        return any ? next : prev
      })
      rafId = requestAnimationFrame(tick)
    }
    const needAnim = curves.some((_, i) => (curveProgress[i] ?? 0) < 1)
    if (needAnim) rafId = requestAnimationFrame(tick)
    return () => {
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [curves])

  const handleCanvasClick = (e) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const scale = CANVAS_SIZE / rect.width
    const px = (e.clientX - rect.left) * scale
    const py = (e.clientY - rect.top) * scale
    const [x0, y0] = pixelToMath(px, py)
    if (x0 < X_MIN || x0 > X_MAX || y0 < Y_MIN || y0 > Y_MAX) return

    const f = compileFn(expr)
    if (!f) {
      setError('请输入合法的 f(x,y) 表达式')
      return
    }
    setError('')

    const forward = integrateForward(f, x0, y0)
    const backward = integrateBackward(f, x0, y0)
    const allPoints = [...backward.slice(1).reverse(), ...forward]

    setCurves((c) => [...c, { points: allPoints }])
    setCurveProgress((p) => ({ ...p, [curves.length]: 0 }))
  }

  const handleClear = () => {
    setCurves([])
    setCurveProgress({})
    setError('')
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col items-center py-8 px-4">
      <div className="max-w-2xl w-full">
        <h1 className="text-2xl font-semibold text-slate-100 mb-1 tracking-tight">
          微分方程解曲线绘制
        </h1>
        <p className="text-slate-400 text-sm mb-6">
          dy/dx = f(x, y)，输入 f(x,y) 后点击画布即可绘制通过该点的解曲线
        </p>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <label className="text-slate-300 text-sm font-medium">f(x, y) =</label>
          <input
            type="text"
            value={expr}
            onChange={(e) => setExpr(e.target.value)}
            placeholder="例如 x - y 或 sin(x)"
            className="flex-1 min-w-[200px] px-4 py-2.5 rounded-lg bg-slate-800 border border-slate-600 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-transparent"
          />
          <button
            type="button"
            onClick={handleClear}
            className="px-4 py-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 text-sm font-medium transition-colors"
          >
            清除所有曲线
          </button>
        </div>

        {error && (
          <p className="text-amber-400 text-sm mb-3" role="alert">
            {error}
          </p>
        )}

        <div className="rounded-xl overflow-hidden border border-slate-700 bg-slate-800/50 shadow-xl">
          <canvas
            ref={canvasRef}
            className="block cursor-crosshair"
            style={{ width: CANVAS_SIZE, height: CANVAS_SIZE }}
            onClick={handleCanvasClick}
            title="点击画布上一点绘制通过该点的解曲线"
          />
        </div>

        <p className="mt-3 text-slate-500 text-xs">
          坐标系 x ∈ [-5, 5]，y ∈ [-5, 5] · 使用 RK4 数值积分 · 支持 mathjs 语法（如 sin, cos, exp, sqrt）
        </p>
      </div>
    </div>
  )
}
