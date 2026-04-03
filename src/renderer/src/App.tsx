import { useEffect, useState, useRef } from 'react'
import tracksData from './assets/tracks.json'

function TrackMap(): React.JSX.Element {
  const [telemetry, setTelemetry] = useState<any>({ trackName: 'Connecting...', trackId: 100, cars: [] })
  const [isEditMode, setIsEditMode] = useState<boolean>(false)
  const [winSize, setWinSize] = useState<number>(400);
  
  const pathRef = useRef<SVGPathElement>(null)
  const pathLengthRef = useRef<number>(0)
  
  // Track corners state for rendering corner text positions safely
  const [cornerCoords, setCornerCoords] = useState<{name?: string, number: string, x: number, y: number}[]>([])

  // Resolve current track config
  // @ts-ignore
  const trackConfig = tracksData[telemetry.trackId?.toString()] || tracksData['100']
  
  // Use dynamically loaded SVG if available, otherwise config SVG
  const activeSvgPath = telemetry.svgData?.d || trackConfig.svgPath
  const activeViewBox = telemetry.svgData?.viewBox || trackConfig.viewBox || "0 0 300 300"
  
  // Calculate relative coordinate scale (assuming dynamic window width)
  const vbParts = activeViewBox.split(/[ ,]+/)
  const vbWidth = Number(vbParts[2]) || 300
  const scale = vbWidth / winSize

  useEffect(() => {
    const listener = (_event: any, data: any) => {
      setTelemetry(data)
    }

    const modeListener = (_event: any, mode: boolean) => {
      setIsEditMode(mode)
    }

    if (window.electron?.ipcRenderer) {
      window.electron.ipcRenderer.on('telemetry', listener)
      window.electron.ipcRenderer.on('edit-mode-toggled', modeListener)
    }

    // For local dev mockup if no window.electron
    let mockInterval: any;
    if (!window.electron) {
      mockInterval = setInterval(() => {
        setTelemetry((prev: any) => ({
          trackName: 'Simulated Circuit',
          trackId: 100,
          cars: prev.cars?.length ? 
            prev.cars.map((c: number) => (c + 0.003) % 1) : [0.0, 0.1, 0.12, 0.45],
          positions: [1, 2, 3, 4],
          colors: { 1: '#00ccff', 2: '#00ccff', 3: '#ffaa00' } // Fake class colors
        }))
      }, 16)
    }

    return () => {
      if (window.electron?.ipcRenderer) {
        window.electron.ipcRenderer.removeAllListeners('telemetry')
        window.electron.ipcRenderer.removeAllListeners('edit-mode-toggled')
      }
      if (mockInterval) clearInterval(mockInterval)
    }
  }, [])

  // Sync window size locally for coordinate scaling calculation
  useEffect(() => {
    const handleResize = () => setWinSize(window.innerWidth);
    window.addEventListener('resize', handleResize);
    handleResize();
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Handle scroll wheel resizing
  const handleWheel = (e: React.WheelEvent) => {
    if (!isEditMode) return;
    const delta = e.deltaY > 0 ? -20 : 20;
    const newSize = Math.max(100, Math.min(1200, winSize + delta));
    if (window.electron?.ipcRenderer) {
      window.electron.ipcRenderer.send('resize-window', { width: newSize, height: newSize });
    }
  };

  // Calculate corner positions when track or path changes
  useEffect(() => {
    if (pathRef.current && trackConfig.corners) {
      const length = pathRef.current.getTotalLength()
      pathLengthRef.current = length
      
      const baseline = telemetry.svgData?.baseline || 0;
      const clockwise = telemetry.svgData?.clockwise !== false;

      const coords = trackConfig.corners.map((corner: any) => {
         // safety check
         if (length <= 0) return { ...corner, x: 0, y: 0 };
         try {
           let pct = corner.pct;
           if (clockwise) {
             pct = (pct - baseline + 1.0) % 1.0;
           } else {
             pct = (baseline - pct + 1.0) % 1.0;
           }
           
           const pt = pathRef.current!.getPointAtLength(length * pct)
           return { ...corner, x: pt.x, y: pt.y }
         } catch {
           return { ...corner, x: 0, y: 0 }
         }
      })
      setCornerCoords(coords)
    }
  }, [trackConfig, activeSvgPath, telemetry.svgData])

  return (
    <div 
      onWheel={handleWheel}
      style={{
        width: '100%',
        height: '100%',
        padding: '24px',
        boxSizing: 'border-box',
        // 0.01 opacity strictly blocks the Electron pure black compositor bug on Windows while remaining visually perfectly invisible.
        background: isEditMode ? 'rgba(25, 25, 25, 0.85)' : 'rgba(0, 0, 0, 0.01)',
        borderRadius: '8px',
        border: isEditMode ? '3px dashed #888' : 'none',
        display: 'flex',
      flexDirection: 'column',
      position: 'relative',
      transition: 'border 0.3s',
      // @ts-ignore
      WebkitAppRegion: isEditMode ? 'drag' : 'no-drag'
    }}>
      {/* Header - Only visible in Edit Mode */}
      {isEditMode && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', zIndex: 10 }}>
          <div>
             <h2 style={{ 
               margin: 0, fontSize: '12px', color: '#888', fontFamily: 'monospace'
             }}>
               EDIT MODE: DRAG TO MOVE
             </h2>
            <h1 style={{ 
              margin: '4px 0 0 0', 
              fontSize: '16px', 
              fontWeight: 500,
              color: '#eee'
            }}>
              Press Ctrl+Shift+O to lock, Use Mouse Wheel to Scale
            </h1>
          </div>
        </div>
      )}

      {/* SVG Map Container (no-drag allows scroll wheel to register) */}
      { /* @ts-ignore */ }
      <div style={{ flex: 1, position: 'relative', marginTop: '20px', WebkitAppRegion: 'no-drag' }}>
        <svg viewBox={activeViewBox} style={{ width: '100%', height: '100%' }}>
          
          {/* Grey Minimalist Track Line */}
          <path
            ref={pathRef}
            d={activeSvgPath}
            fill="none"
            stroke="#666666"
            strokeWidth="4"
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Render Corner Names/Numbers permanently on map */}
          {cornerCoords.map((corner, i) => (
             <g key={`corner-${i}`} transform={`translate(${corner.x}, ${corner.y})`}>
               <text 
                 x={10 * scale} y={4 * scale} 
                 fill="#999" 
                 fontSize={10 * scale} 
                 fontWeight="600"
                 fontFamily="sans-serif"
               >
                 {corner.name || `T${corner.number}`}
               </text>
             </g>
          ))}

          {/* Render Cars */}
          {telemetry.cars && telemetry.cars.map((distPct: number, idx: number) => {
            if (!pathRef.current) return null;
            
            const baseline = telemetry.svgData?.baseline || 0;
            const clockwise = telemetry.svgData?.clockwise !== false;
            
            let cleanPct = distPct < 0 ? 0 : distPct;
            let finalPct = cleanPct;
            if (clockwise) {
              finalPct = (cleanPct - baseline + 1.0) % 1.0;
            } else {
              finalPct = (baseline - cleanPct + 1.0) % 1.0;
            }
            
            const len = Math.max(0, pathLengthRef.current * finalPct);
            
            let coords = { x: 0, y: 0 };
            try {
               const pt = pathRef.current.getPointAtLength(len);
               coords = { x: pt.x, y: pt.y };
            } catch (e) {
               return null;
            }

            const isPlayer = idx === 0;
            // Use telemetry.colors mapping or default to light grey
            const carClassColor = telemetry.colors?.[idx] || '#aaaaaa';

            return (
              <g key={`car-${idx}`} style={{ transform: `translate(${coords.x}px, ${coords.y}px)` }}>
                {/* Ping shadow for the player */}
                {isPlayer && (
                   <circle cx="0" cy="0" r={10 * scale} fill="none" stroke="#ffffff" strokeWidth={1.5 * scale} className="ping-animation" />
                )}
                
                {/* Clean player accent dot */}
                <circle
                  cx="0"
                  cy="0"
                  r={isPlayer ? Math.floor(5 * scale) : Math.floor(4 * scale)}
                  fill={isPlayer ? '#ffffff' : carClassColor}
                  stroke={isPlayer ? '#ff3366' : '#1b1b1b'}
                  strokeWidth={1.5 * scale}
                  style={{ transition: 'all 0.05s linear' }}
                />
                
                {/* Opponent Race Position Label */}
                {!isPlayer && telemetry.positions && telemetry.positions[idx] && (
                  <text 
                    x={8 * scale} y={3 * scale} 
                    fill="#cccccc" 
                    fontSize={9 * scale} 
                    fontWeight="500"
                  >
                    P{telemetry.positions[idx]}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>

      {/* Add ping animation for player focus */}
      <style>{`
        @keyframes ping {
          0% { transform: scale(0.6); opacity: 0.8; }
          100% { transform: scale(1.6); opacity: 0; }
        }
        .ping-animation {
          animation: ping 1.2s cubic-bezier(0, 0, 0.2, 1) infinite;
        }
      `}</style>
    </div>
  )
}

function App(): React.JSX.Element {
  return (
    <div style={{ width: '100%', height: '100%', overflow: 'hidden', padding: '0', margin: '0', boxSizing: 'border-box' }}>
      <TrackMap />
    </div>
  )
}

export default App
