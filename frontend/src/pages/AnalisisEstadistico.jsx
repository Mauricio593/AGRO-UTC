import React, { useMemo, useState } from 'react';
import html2pdf from 'html2pdf.js';
import { Bar, Chart, Pie, Line, Scatter } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  PointElement,
  ArcElement
} from 'chart.js';

import { BoxPlotController, BoxAndWiskers } from '@sgratzl/chartjs-chart-boxplot';
import ChartDataLabels from 'chartjs-plugin-datalabels';

// PARÁMETROS AJUSTABLES DE CALIDAD Y TAMAÑO EN PDF
const CALIDAD_GRAFICOS = 3;    // 2 = Estándar | 3 = Alta Definición HD (Recomendado) | 4 = Ultra HD
const ESCALA_PDF = 3;          // Nitidez general de tablas y textos en el PDF
const ANCHO_GRAFICO_PDF = 700; // Ancho exacto (en px) para encajar en hoja A4 sin recortar tratamientos
const ALTO_GRAFICO_PDF = 190;  // Alto (en px) para que ambos gráficos quepan en una sola hoja

const pluginLetrasANOVA = {
  id: 'letrasAnova',
  afterDatasetsDraw(chart, args, options) {
    if (!options || !options.letras) return;

    const { ctx } = chart;
    const barDatasetIndex = chart.config.data.datasets.findIndex(ds => ds.type === 'bar');
    if (barDatasetIndex === -1) return;

    const meta = chart.getDatasetMeta(barDatasetIndex);
    if (!meta || !meta.data) return;
    
    ctx.save();
    ctx.font = 'bold 11px Arial'; 
    ctx.fillStyle = '#111827'; 
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    meta.data.forEach((bar, index) => {
      const letra = options.letras[index]; 
      if (letra) {
        ctx.fillText(letra, bar.x, bar.y - 5); 
      }
    });
    ctx.restore();
  }
};

ChartJS.register(
  CategoryScale, LinearScale, BarElement, LineElement, Title, Tooltip, Legend, PointElement, ArcElement, 
  pluginLetrasANOVA, BoxPlotController, BoxAndWiskers, ChartDataLabels
);

const AnalisisEstadistico = ({ 
  valores, 
  tratamientos, 
  nombreVariable = "Variable no especificada", 
  nombreCultivo = "Cultivo no especificado",
  nombreLote = "Mes no especificado",
  anio = "Año no especificado" 
}) => {
  
  const [grafico1, setGrafico1] = useState('barras');
  const [grafico2, setGrafico2] = useState('lineas');

  const resultados = useMemo(() => {
    if (!valores || valores.length === 0) return null;

    const grupos = {};
    valores.forEach(v => {
      if (!grupos[v.tratamiento]) grupos[v.tratamiento] = [];
      grupos[v.tratamiento].push(v.valor);
    });

    const idsTratamientos = Object.keys(grupos);
    const nTotal = valores.length;
    const kGrupos = idsTratamientos.length;

    const maxRepeticiones = Math.max(...Object.values(grupos).map(arr => arr.length));
    const tablaCrudos = idsTratamientos.map(id => {
      const nombre = tratamientos.find(t => t.id === parseInt(id))?.nombre || `Trat ${id}`;
      return { id, nombre, valores: grupos[id] };
    });

    let sumaTotalGlobal = 0;
    const datosTabla = [];

    idsTratamientos.forEach(id => {
      const vals = grupos[id];
      const n = vals.length;
      const suma = vals.reduce((a, b) => a + b, 0);
      const media = suma / n;
      const nombre = tratamientos.find(t => t.id === parseInt(id))?.nombre || `Trat ${id}`;
      
      sumaTotalGlobal += suma;
      datosTabla.push({ id, nombre, media, n, suma });
    });

    const mediaGlobal = sumaTotalGlobal / nTotal;
    let scEntre = 0;
    let scError = 0;

    datosTabla.forEach(grupo => {
      scEntre += grupo.n * Math.pow(grupo.media - mediaGlobal, 2);
      grupos[grupo.id].forEach(v => {
        scError += Math.pow(v - grupo.media, 2);
      });
    });

    const glError = nTotal - kGrupos;
    const cme = scError / glError; 
    const errorExperimental = cme; 
    const cv = (Math.sqrt(cme) / mediaGlobal) * 100;

    datosTabla.sort((a, b) => b.media - a.media);
    
    const tablaQ = { 2: 2.87, 3: 3.44, 4: 3.79, 5: 4.04, 6: 4.23, 7: 4.39, 8: 4.53 };
    const qTukey = tablaQ[kGrupos] || 3.8; 
    const nPromedio = nTotal / kGrupos; 
    const hsd = qTukey * Math.sqrt(cme / nPromedio);

    const rangosMaximos = [];
    for (let i = 0; i < datosTabla.length; i++) {
      let j = i;
      while (j + 1 < datosTabla.length && Math.abs(datosTabla[i].media - datosTabla[j + 1].media) <= hsd) {
        j++;
      }
      
      const estaContenido = rangosMaximos.some(r => i >= r.inicio && j <= r.fin);
      if (!estaContenido) {
        rangosMaximos.push({ inicio: i, fin: j, letra: String.fromCharCode(97 + rangosMaximos.length) });
      }
    }

    datosTabla.forEach((d, idx) => {
      d.rango = rangosMaximos
        .filter(r => idx >= r.inicio && idx <= r.fin)
        .map(r => r.letra)
        .join(' ');
    });

    return { datosTabla, cme, errorExperimental, cv, mediaGlobal, tablaCrudos, maxRepeticiones };
  }, [valores, tratamientos]);

  if (!resultados) return <p style={{ color: '#6b7280', textAlign: 'center', marginTop: '20px' }}>Datos insuficientes.</p>;

  const colores = ['#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEEAD', '#D4A5A5', '#9B59B6', '#3498DB'];
  const labels = resultados.datosTabla.map(d => d.nombre);
  const medias = resultados.datosTabla.map(d => d.media);
  const rangos = resultados.datosTabla.map(d => d.rango);

  const scatterValues = [];
  resultados.datosTabla.forEach(d => {
    const datosCrudos = resultados.tablaCrudos.find(t => t.id === d.id);
    datosCrudos.valores.forEach(v => {
      if (v !== undefined && v !== null) scatterValues.push({ x: d.nombre, y: v });
    });
  });

  // CONFIGURACIÓN UNIFICADA DE GRÁFICOS (Sirve tanto para pantalla como para el PDF en HD)
  const obtenerConfigChart = (tipo, paraPDF = false) => {
    const opcionesBase = {
      responsive: !paraPDF,
      maintainAspectRatio: false,
      devicePixelRatio: CALIDAD_GRAFICOS,
      animation: false,
      plugins: { 
        legend: { 
          display: true, 
          position: 'bottom', 
          labels: { boxWidth: 12, color: '#111827', font: { size: 11, family: 'Arial' } } 
        } 
      },
      scales: {
        x: { ticks: { color: '#111827', font: { size: 11, family: 'Arial' } } },
        y: { ticks: { color: '#111827', font: { size: 11, family: 'Arial' } } }
      }
    };

    switch (tipo) {
      case 'barras':
        return {
          type: 'bar',
          data: {
            labels: [...labels],
            datasets: [
              {
                type: 'line',
                label: 'Media Global',
                data: Array(labels.length).fill(resultados.mediaGlobal),
                borderColor: '#E74C3C',
                borderWidth: 1.5,
                borderDash: [5, 5],
                fill: false,
                pointRadius: 0,
                order: 1,
                datalabels: { display: false } 
              },
              {
                type: 'bar',
                label: 'Media del Tratamiento',
                data: [...medias],
                backgroundColor: resultados.datosTabla.map((_, i) => colores[i % colores.length]),
                borderColor: 'rgba(0,0,0,0.15)',
                borderWidth: 1,
                borderRadius: 2,
                order: 2,
                datalabels: {
                  display: true,
                  color: '#ffffff',
                  anchor: 'end',
                  align: 'bottom',
                  font: { weight: 'bold', size: 10 },
                  formatter: (v) => v.toFixed(2)
                }
              }
            ]
          },
          options: {
            ...opcionesBase,
            plugins: {
              ...opcionesBase.plugins,
              letrasAnova: { letras: [...rangos] }
            },
            scales: {
              y: { ...opcionesBase.scales.y, beginAtZero: true, suggestedMax: Math.max(...medias) * 1.18 },
              x: { ...opcionesBase.scales.x, grid: { display: false } }
            }
          }
        };

      case 'lineas':
        return {
          type: 'line',
          data: {
            labels: [...labels],
            datasets: [
              {
                label: 'Tendencia de Medias',
                data: [...medias],
                borderColor: '#3498DB',
                backgroundColor: '#3498DB',
                borderWidth: 2,
                fill: false,
                tension: 0.1,
                pointRadius: 4,
                datalabels: {
                  display: true,
                  align: 'top',
                  color: '#111827',
                  font: { weight: 'bold', size: 10 },
                  formatter: (v) => v.toFixed(2)
                }
              }
            ]
          },
          options: {
            ...opcionesBase,
            scales: {
              y: { ...opcionesBase.scales.y, beginAtZero: true, suggestedMax: Math.max(...medias) * 1.15 },
              x: { ...opcionesBase.scales.x, grid: { display: false } }
            }
          }
        };

      case 'sectores':
        return {
          type: 'pie',
          data: {
            labels: [...labels],
            datasets: [
              {
                data: [...medias],
                backgroundColor: resultados.datosTabla.map((_, i) => colores[i % colores.length]),
                borderColor: '#ffffff',
                borderWidth: 1.5,
                datalabels: {
                  display: true,
                  color: '#fff',
                  font: { weight: 'bold', size: 11 },
                  formatter: (v) => v.toFixed(2)
                }
              }
            ]
          },
          options: {
            responsive: !paraPDF,
            maintainAspectRatio: false,
            devicePixelRatio: CALIDAD_GRAFICOS,
            animation: false,
            plugins: {
              legend: { position: 'right', labels: { color: '#111827', font: { size: 11 } } }
            }
          }
        };

      case 'dispersion':
        return {
          type: 'scatter',
          data: {
            datasets: [
              {
                label: 'Dispersión de Repeticiones',
                data: scatterValues.map(p => ({ ...p })),
                backgroundColor: '#E74C3C',
                pointRadius: 4,
                datalabels: { display: false }
              }
            ]
          },
          options: {
            ...opcionesBase,
            scales: {
              x: { type: 'category', labels: [...labels], grid: { display: false }, ticks: { color: '#111827', font: { size: 11 } } },
              y: { beginAtZero: true, grid: { color: '#f3f4f6' }, ticks: { color: '#111827', font: { size: 11 } } }
            }
          }
        };

      case 'boxplot':
        return {
          type: 'boxplot',
          data: {
            labels: [...labels],
            datasets: [
              {
                label: 'Distribución',
                data: resultados.datosTabla.map(d =>
                  resultados.tablaCrudos.find(t => t.id === d.id).valores.filter(v => v !== undefined && v !== null)
                ),
                backgroundColor: 'rgba(52, 152, 219, 0.4)',
                borderColor: '#2980B9',
                borderWidth: 1.5,
                outlierRadius: 3,
                itemRadius: 2
              }
            ]
          },
          options: {
            ...opcionesBase,
            scales: {
              x: { ...opcionesBase.scales.x, grid: { display: false } },
              y: { ...opcionesBase.scales.y, beginAtZero: true }
            }
          }
        };

      default:
        return null;
    }
  };

  // DIBUJA EL GRÁFICO CON EL ANCHO COMPLETO DE LA HOJA A4 PARA QUE SALGAN LOS 4 TRATAMIENTOS
  const generarImagenGraficoPDF = (tipo) => {
    const config = obtenerConfigChart(tipo, true);
    if (!config) return null;

    const contenedorTemp = document.createElement('div');
    contenedorTemp.style.position = 'fixed';
    contenedorTemp.style.left = '-9999px';
    contenedorTemp.style.top = '0';
    contenedorTemp.style.width = `${ANCHO_GRAFICO_PDF}px`;
    contenedorTemp.style.height = `${ALTO_GRAFICO_PDF}px`;
    contenedorTemp.style.backgroundColor = '#ffffff';

    const canvasTemp = document.createElement('canvas');
    canvasTemp.style.width = `${ANCHO_GRAFICO_PDF}px`;
    canvasTemp.style.height = `${ALTO_GRAFICO_PDF}px`;
    canvasTemp.width = ANCHO_GRAFICO_PDF;
    canvasTemp.height = ALTO_GRAFICO_PDF;

    contenedorTemp.appendChild(canvasTemp);
    document.body.appendChild(contenedorTemp);

    let dataUrl = null;
    try {
      const chartTemp = new ChartJS(canvasTemp, config);
      chartTemp.update('none');
      dataUrl = canvasTemp.toDataURL('image/png', 1.0);
      chartTemp.destroy();
    } finally {
      document.body.removeChild(contenedorTemp);
    }

    return dataUrl;
  };

  const renderGrafico = (tipo) => {
    const alturaGrafico = '200px'; 
    const estiloParrafo = { fontSize: '10px', color: '#4b5563', margin: '5px 0 0 0', textAlign: 'justify', lineHeight: '1.2' };
    const estiloTitulo = { textAlign: 'center', fontSize: '12px', fontWeight: 'bold', margin: '0 0 8px 0' };
    const canvasKey = `grafico-${tipo}-${nombreVariable.replace(/\s+/g, '')}`;
    const config = obtenerConfigChart(tipo, false);

    if (!config) return null;

    const textos = {
      barras: { titulo: 'Análisis de Medias (Tukey)', nota: 'Letras iguales = sin diferencias significativas.' },
      lineas: { titulo: 'Tendencia de Medias', nota: 'Evolución de las medias a lo largo de los tratamientos.' },
      sectores: { titulo: 'Proporción de Medias', nota: 'Proporción de cada tratamiento respecto al total.' },
      dispersion: { titulo: 'Dispersión de Repeticiones', nota: 'Dispersión real de los datos recolectados.' },
      boxplot: { titulo: 'Variabilidad (Boxplot)', nota: 'Muestra la dispersión y la mediana de los datos.' }
    };

    return (
      <>
        <p style={estiloTitulo}>{textos[tipo].titulo}</p>
        <div
          className="contenedor-grafico-pdf"
          style={{ height: alturaGrafico, width: '100%', display: 'flex', justifyContent: 'center' }}
        >
          {tipo === 'barras' && <Bar key={canvasKey} data={config.data} options={config.options} />}
          {tipo === 'lineas' && <Line key={canvasKey} data={config.data} options={config.options} />}
          {tipo === 'sectores' && <Pie key={canvasKey} data={config.data} options={config.options} />}
          {tipo === 'dispersion' && <Scatter key={canvasKey} data={config.data} options={config.options} />}
          {tipo === 'boxplot' && <Chart key={canvasKey} type="boxplot" data={config.data} options={config.options} />}
        </div>
        <p style={estiloParrafo}><strong>Nota:</strong> {textos[tipo].nota}</p>
      </>
    );
  };

  // CONFIGURACIÓN DEL PDF: REEMPLAZA LOS CANVAS POR IMÁGENES HD CON LOS 4 TRATAMIENTOS
  const obtenerOpcionesPDF = () => {
    const imagenesHD = [
      generarImagenGraficoPDF(grafico1),
      generarImagenGraficoPDF(grafico2)
    ];

    return {
      margin:       [0.3, 0.35, 0.3, 0.35],
      filename:     `Reporte_Estadistico.pdf`,
      image:        { type: 'png', quality: 1 },
      html2canvas:  { 
        scale: ESCALA_PDF,
        useCORS: true, 
        backgroundColor: '#ffffff',
        windowWidth: 820,
        scrollY: 0,
        onclone: (clonedDoc) => {
          const clonedReport = clonedDoc.getElementById('documento-reporte');
          if (!clonedReport) return;

          clonedReport.style.width = '730px';
          clonedReport.style.maxWidth = '730px';

          const contenedores = clonedReport.querySelectorAll('.contenedor-grafico-pdf');
          contenedores.forEach((contenedor, idx) => {
            const imgDataUrl = imagenesHD[idx];
            if (!imgDataUrl) return;

            contenedor.innerHTML = '';
            contenedor.style.height = 'auto';
            contenedor.style.display = 'block';

            const img = clonedDoc.createElement('img');
            img.src = imgDataUrl;
            img.style.width = '100%';
            img.style.height = 'auto';
            img.style.display = 'block';
            contenedor.appendChild(img);
          });
        }
      },
      jsPDF:        { unit: 'in', format: 'a4', orientation: 'portrait' },
      pagebreak:    { mode: ['css', 'legacy'], avoid: ['.no-cortar'] }
    };
  };

  const exportarPDF = () => html2pdf().set(obtenerOpcionesPDF()).from(document.getElementById('documento-reporte')).save();
  const previsualizarPDF = () => html2pdf().set(obtenerOpcionesPDF()).from(document.getElementById('documento-reporte')).output('bloburl').then(url => window.open(url, '_blank'));

  return (
    <div style={{ padding: '10px', fontFamily: 'Arial, sans-serif', width: '100%', boxSizing: 'border-box' }}>
      
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '10px', gap: '8px', flexWrap: 'wrap' }}>
        <button onClick={previsualizarPDF} style={{ backgroundColor: '#45B7D1', color: 'white', padding: '6px 12px', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}>👁️ Vista Previa</button>
        <button onClick={exportarPDF} style={{ backgroundColor: '#10b981', color: 'white', padding: '6px 12px', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}>📄 PDF</button>
      </div>

      <div id="documento-reporte" style={{ backgroundColor: 'white', padding: '15px', border: '1px solid #d1d5db', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
        
        <div style={{ textAlign: 'center', marginBottom: '12px', borderBottom: '2px solid black', paddingBottom: '8px' }}>
          <h2 style={{ margin: '0 0 4px 0', fontSize: '16px', textTransform: 'uppercase' }}>Reporte Estadístico</h2>
          <div style={{ display: 'flex', justifyContent: 'center', gap: '15px', fontSize: '12px', color: '#374151', flexWrap: 'wrap' }}>
            <p style={{ margin: 0 }}>Cultivo: <strong>{nombreCultivo}</strong></p>
            <p style={{ margin: 0 }}>Mes: <strong>{nombreLote}</strong></p>
            <p style={{ margin: 0 }}>Año: <strong>{anio}</strong></p>
            <p style={{ margin: 0 }}>Var: <strong>{nombreVariable}</strong></p>
          </div>
        </div>

        <div className="no-cortar" style={{ marginBottom: '14px', overflowX: 'auto', breakInside: 'avoid', pageBreakInside: 'avoid' }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '13px' }}>1. Datos de Campo</h4>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', minWidth: '400px' }}>
            <thead>
              <tr>
                <th style={{ padding: '4px', borderBottom: '1px solid black', borderTop: '1px solid black', textAlign: 'left' }}>TRAT</th>
                {Array.from({ length: resultados.maxRepeticiones }).map((_, i) => (
                  <th key={i} style={{ padding: '4px', borderBottom: '1px solid black', borderTop: '1px solid black', textAlign: 'center' }}>R{i + 1}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {resultados.tablaCrudos.map((fila, index) => (
                <tr key={index}>
                  <td style={{ padding: '4px', borderBottom: '1px solid #e5e7eb', fontWeight: 'bold' }}>{fila.nombre}</td>
                  {Array.from({ length: resultados.maxRepeticiones }).map((_, i) => (
                    <td key={i} style={{ padding: '4px', borderBottom: '1px solid #e5e7eb', textAlign: 'center' }}>{fila.valores[i] !== undefined ? fila.valores[i] : '-'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="no-cortar" style={{ marginBottom: '14px', overflowX: 'auto', breakInside: 'avoid', pageBreakInside: 'avoid' }}>
          <h4 style={{ margin: '0 0 6px 0', fontSize: '13px' }}>2. Comparación de Medias</h4>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11px', minWidth: '350px' }}>
            <thead>
              <tr>
                <th style={{ padding: '4px', borderBottom: '1px solid #000', borderTop: '1px solid #000', textAlign: 'left' }}>TRATAMIENTO</th>
                <th style={{ padding: '4px', borderBottom: '1px solid #000', borderTop: '1px solid #000', textAlign: 'center' }}>MEDIA</th>
                <th style={{ padding: '4px', borderBottom: '1px solid #000', borderTop: '1px solid #000', textAlign: 'center' }}>RANGO</th>
              </tr>
            </thead>
            <tbody>
              {resultados.datosTabla.map((reg, index) => (
                <tr key={index}>
                  <td style={{ padding: '4px', borderBottom: '1px solid #e5e7eb' }}>{reg.nombre}</td>
                  <td style={{ padding: '4px', borderBottom: '1px solid #e5e7eb', textAlign: 'center' }}>{reg.media.toFixed(2)}</td>
                  <td style={{ padding: '4px', borderBottom: '1px solid #e5e7eb', fontWeight: 'bold', textAlign: 'center' }}>{reg.rango}</td>
                </tr>
              ))}
              <tr>
                <td style={{ padding: '4px', fontWeight: 'bold', borderBottom: '1px solid #e5e7eb' }}>E.E</td>
                <td style={{ padding: '4px', borderBottom: '1px solid #e5e7eb', textAlign: 'center' }}>{resultados.errorExperimental.toFixed(2)}</td>
                <td style={{ padding: '4px', borderBottom: '1px solid #e5e7eb' }}></td>
              </tr>
              <tr>
                <td style={{ padding: '4px', fontWeight: 'bold', borderBottom: '1px solid #000' }}>CV (%)</td>
                <td style={{ padding: '4px', borderBottom: '1px solid #000', textAlign: 'center' }}>{resultados.cv.toFixed(2)}</td>
                <td style={{ padding: '4px', borderBottom: '1px solid #000' }}></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid black', paddingBottom: '4px', marginBottom: '10px' }}>
            <h4 style={{ margin: 0, fontSize: '13px', width: '100%', marginBottom: '10px' }}>3. Gráficos</h4>
            
            <div data-html2canvas-ignore="true" style={{ display: 'flex', flexWrap: 'wrap', gap: '15px', fontSize: '11px', width: '100%' }}>
              <div>
                <label style={{ marginRight: '5px', fontWeight: 'bold' }}>Superior:</label>
                <select value={grafico1} onChange={(e) => setGrafico1(e.target.value)} style={{ padding: '3px', fontSize: '11px' }}>
                  <option value="barras">Barras</option>
                  <option value="lineas">Líneas</option>
                  <option value="sectores">Sectores</option>
                  <option value="dispersion">Dispersión</option>
                  <option value="boxplot">Caja</option>
                </select>
              </div>
              <div>
                <label style={{ marginRight: '5px', fontWeight: 'bold' }}>Inferior:</label>
                <select value={grafico2} onChange={(e) => setGrafico2(e.target.value)} style={{ padding: '3px', fontSize: '11px' }}>
                  <option value="barras">Barras</option>
                  <option value="lineas">Líneas</option>
                  <option value="sectores">Sectores</option>
                  <option value="dispersion">Dispersión</option>
                  <option value="boxplot">Caja</option>
                </select>
              </div>
            </div>
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
            <div className="no-cortar" style={{ width: '100%', breakInside: 'avoid', pageBreakInside: 'avoid' }}>{renderGrafico(grafico1)}</div>
            <div className="no-cortar" style={{ width: '100%', breakInside: 'avoid', pageBreakInside: 'avoid' }}>{renderGrafico(grafico2)}</div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default AnalisisEstadistico;
