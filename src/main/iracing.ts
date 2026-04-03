import { IRacingSDK } from 'irsdk-node';
import { BrowserWindow } from 'electron';
import https from 'https';

let iracing: IRacingSDK | null = null;
let interval: ReturnType<typeof setInterval> | null = null;
let currentTrackId: number | null = null;
let currentSvgCache: { viewBox: string, d: string } | null = null;

// Convert decimal to hex
function getHexColor(dec: any) {
  if (dec == null) return '#cccccc';
  let hex = Number(dec).toString(16);
  while (hex.length < 6) hex = '0' + hex;
  return '#' + hex;
}

function fetchTrackSvg(trackId: number, callback: (svg: any) => void) {
  const svgUrl = `https://raw.githubusercontent.com/iTelemetry/iracing-tracks/main/svgs/${trackId}.svg`;
  const configUrl = `https://raw.githubusercontent.com/iTelemetry/iracing-tracks/main/configs/${trackId}.json`;
  
  let viewBox = '';
  let pathD = '';
  let baseline = 0;
  let clockwise = true;

  // Simple Promise wrapper for native https
  const fetchUrl = (url: string) => new Promise<string>((resolve, reject) => {
    https.get(url, (res) => {
      if (res.statusCode !== 200) return resolve('');
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve(data));
    }).on('error', reject);
  });

  Promise.all([fetchUrl(svgUrl), fetchUrl(configUrl)]).then(([svgData, configData]) => {
    if (!svgData) {
      callback(null);
      return;
    }
    
    const viewBoxMatch = svgData.match(/viewBox="(.*?)"/s);
    const pathMatch = svgData.match(/ d="(.*?)"/s);
    if (viewBoxMatch && pathMatch) {
      viewBox = viewBoxMatch[1];
      pathD = pathMatch[1];
    }

    if (configData) {
      try {
        const config = JSON.parse(configData);
        baseline = config.baseline || 0;
        if (config.clockwise !== undefined) clockwise = config.clockwise;
      } catch (e) {}
    }

    if (pathD) {
      callback({ viewBox, d: pathD, baseline, clockwise });
    } else {
      callback(null);
    }
  }).catch(() => callback(null));
}

export function startIRacingTelemetry(mainWindow: BrowserWindow) {
  if (iracing) return;

  iracing = new IRacingSDK();
  iracing.startSDK();

  interval = setInterval(() => {
    if (iracing?.waitForData(0)) {
      const carDistPct = iracing.getTelemetryVariable('CarIdxLapDistPct');
      const carPos = iracing.getTelemetryVariable('CarIdxPosition');
      const sessionTime = iracing.getTelemetryVariable('SessionTime');
      
      const sessionData = iracing.getSessionData();
      let trackName = 'Unknown Track';
      let trackId = 100;
      
      if (sessionData && sessionData.WeekendInfo) {
          trackName = sessionData.WeekendInfo.TrackDisplayName || trackName;
          trackId = sessionData.WeekendInfo.TrackID || 100;
      }

      // Check if we need to download SVG
      if (trackId !== currentTrackId) {
         currentTrackId = trackId;
         currentSvgCache = null; // Clear old
         fetchTrackSvg(trackId, (svg) => {
           if (svg) currentSvgCache = svg;
         });
      }

      // Map class colors
      const classColors: Record<number, string> = {};
      if (sessionData?.DriverInfo?.Drivers) {
        sessionData.DriverInfo.Drivers.forEach((d: any) => {
           if (d.CarIdx !== undefined) {
             classColors[d.CarIdx] = getHexColor(d.CarClassColor);
           }
        });
      }
      
      if (carDistPct && carDistPct.value) {
        mainWindow.webContents.send('telemetry', {
          time: sessionTime?.value || 0,
          trackName: trackName,
          trackId: trackId,
          svgData: currentSvgCache,
          cars: carDistPct.value,
          positions: carPos?.value,
          colors: classColors
        });
      }
    }
  }, 16);
}

export function stopIRacingTelemetry() {
  if (interval) clearInterval(interval);
  if (iracing) {
    iracing.stopSDK();
  }
}
