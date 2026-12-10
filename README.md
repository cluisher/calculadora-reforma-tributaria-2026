# Calculadora de impacto · Reforma tributaria 2026

Calculadora web, sin dependencias de servidor, que estima cuánto cambiaría tu
bolsillo en 2027 frente a 2026 con la ponencia para primer debate del
**Proyecto de Ley 477 de 2026** ("Ley de Rescate Económico", aprobada en primer
debate el 4 de diciembre de 2026). El segundo debate está citado para el 14 de
diciembre de 2026; hasta entonces, el texto aprobado en primer debate sigue siendo
la referencia vigente.

> **Aviso:** el proyecto aún está en trámite y puede cambiar. Esta herramienta es
> informativa e independiente: no es un sitio oficial del Gobierno de Colombia ni
> constituye asesoría tributaria.

## Funcionalidad

- Perfiles combinables: **empleado**, **independiente** y **empresa**.
- Ingresos mensuales, costos deducibles, dependientes y gastos del hogar.
- Gastos con frecuencia **mensual o anual**: SOAT, predial, RTM, seguro todo
  riesgo, impuesto vehicular y cualquier otro gasto anual. Los anuales se usan
  completos en el cálculo y solo se dividen entre 12 para el equivalente mensual.
- Comparación anual **2026 vs 2027** con inflación esperada y ajuste de ingresos
  configurables.
- Resultado principal: cambio estimado en el disponible neto anual y mensual,
  separando el efecto propio de la reforma, la inflación y el ajuste de ingresos.
- Gráfico comparativo (Chart.js local) y desglose del efecto.
- Descarga del resultado en **PDF** generado con jsPDF (texto, tabla y gráfico).
- Compartición por redes, correo y WhatsApp, además de copia del enlace.
- Metadatos Open Graph y Twitter Card con imagen de vista previa 1200×630.
- Estado guardado en `localStorage` y compartible mediante el hash de la URL
  (`#s=...`). Todo se calcula en el navegador.
- Diseño responsive inspirado en GOV.CO, sin logos ni identidad institucional.
- Accesibilidad: foco visible, etiquetas dinámicas para cada gasto, regiones de
  estado, tabla desplazable con teclado y objetivos táctiles de 44 px.

## Demo en vivo

La calculadora está publicada en Cloudflare Pages:

**https://calculadora-reforma-2026.pages.dev/**

## Cómo ejecutarla

No requiere compilación. Los recursos (fuentes, Chart.js y jsPDF) están incluidos
en `assets/`, por lo que funciona sin conexión una vez cargada la página.

```bash
cd CalculadoraCostoReformaTributaria
python3 -m http.server 8000
# Abre http://127.0.0.1:8000/
```

También puede servirse con cualquier servidor estático (Live Server, `npx serve`,
Nginx, etc.). Abrir `index.html` con `file://` funciona en la mayoría de
navegadores, pero se recomienda servirlo por HTTP para que la descarga del PDF y
la restauración del enlace compartido se comporten igual que en producción.

## Despliegue

El sitio se publica como un proyecto de Cloudflare Pages llamado
`calculadora-reforma-2026`. Para actualizarlo:

```bash
npx wrangler login          # solo la primera vez
./deploy.sh                 # genera dist/ y publica en producción
./deploy.sh mi-rama         # despliegue de vista previa
```

`deploy.sh` copia únicamente los archivos públicos a `dist/`, aplica las
cabeceras de seguridad de `_headers` y sube el resultado. No se publican el
README ni los archivos de configuración.

## Cómo se calcula

Las cifras son **anuales en pesos colombianos**. Para 2027 se aplica el ajuste de
ingresos (por defecto la misma inflación) a los ingresos y costos, y la inflación
a los gastos del hogar.

Cada gasto puede marcarse como **mensual** o **anual**. El total mensual que se
muestra en el formulario suma los gastos mensuales más 1/12 de los anuales; sin
embargo, el cálculo del año usa el valor anual completo. Así, un SOAT, un predial,
una RTM o un seguro todo riesgo no se multiplican por 12 por error.

### Personas naturales (empleado e independiente)

1. **Ingreso bruto anual:** salario y/u honorarios mensuales × 12.
2. **Renta líquida:** ingreso bruto menos costos deducibles del independiente.
3. **Aportes:**
   - Empleado: salud según tabla por tramos de SMMLV (4% en 2026; 4%–9% en 2027)
     y pensión del 4%, con IBC máximo de 25 SMMLV.
   - Independiente: IBC = 40% del ingreso (mínimo 1 SMMLV, máximo 25 SMMLV),
     salud 12,5% en 2026 y 12,5%–15,5% en 2027, pensión 16%.
4. **Deducciones y exenciones:**
   - 2026: 25% exento hasta 790 UVT; deducción de 72 UVT por dependiente (máx. 4);
     tope combinado de 1.340 UVT y 40% de la renta líquida.
   - 2027: 25% exento hasta 630 UVT; se elimina la deducción por dependientes;
     tope combinado de 1.180 UVT y 40% de la renta líquida.
5. **Impuesto de renta:** tabla progresiva en UVT de cada año.

### Empresas

- **Renta ordinaria:** 35% sobre la utilidad (ingresos menos costos). En 2027 se
  suma una sobretasa de 5 puntos (40% total) si la utilidad anual alcanza
  38.000 UVT.
- **SIMPLE:** tarifa por actividad y rango de ingresos brutos en UVT, según la
  tabla de 2026 o la propuesta para 2027 (tope de 130.000 UVT).

### Resultado

```
Disponible neto = ingresos − costos − aportes − impuesto de renta − gastos del hogar
```

El encabezado muestra la diferencia de disponible neto entre 2027 y 2026 (anual y
mensual), y el desglose separa:

- **Solo por la reforma:** cambio en aportes e impuesto con las reglas de cada año.
- **Inflación en gastos:** mayor costo de vida.
- **Ajuste de ingresos:** aumento salarial o de honorarios asumido.

## Parámetros y fuentes

| Parámetro | Valor usado |
| --- | --- |
| UVT 2026 | $52.374 |
| UVT 2027 (propuesta) | $55.673 |
| Salario mínimo 2026 | $1.750.905 |
| Salario mínimo 2027 (estimado) | $1.897.981 |
| Inflación 2027 (por defecto) | 5,5% |
| Ajuste de ingresos (por defecto) | 5,5% |

Fuentes consultadas el 10 de diciembre de 2026:

- estatuto.co · Resumen de la ponencia para primer debate del PL 477 de 2026.
- Actualícese · Nueva tabla de renta para personas naturales.
- El Tiempo · Aportes a salud de empleados e independientes.
- DIAN · Proyecto de resolución de UVT 2027.
- BBVA Research y Bancolombia · Proyecciones de inflación para 2027.
- Deloitte · Alerta sobre la ponencia de la Ley de Rescate Económico.
- Infobae · Segundo debate citado para el 14 de diciembre de 2026.

Los parámetros oficiales (UVT, SMMLV) se pueden editar en "Parámetros oficiales y
ajustes avanzados".

## Seguridad

- Sitio estático sin servidor de datos: todo se calcula en el navegador y ningún
  ingreso se envía a terceros.
- Sin captcha (Turnstile) a propósito: no hay endpoints que reciban envíos y
  Cloudflare Pages entrega el sitio desde su red, así que la concurrencia no
  satura ningún servidor propio. Si algún día existe un backend, ahí sí se
  pondría Turnstile con verificación en el servidor.
- Cifrado: los datos no salen del dispositivo, así que el cifrado en reposo no
  aplica; en tránsito protegen HTTPS/TLS 1.3 de Cloudflare, que con navegadores
  actuales puede negociar intercambio de claves híbrido poscuántico
  (X25519MLKEM768). No se promete «cifrado post-cuántico» de los datos porque
  sería inexacto.
- Cabeceras en `_headers`: CSP (`script-src 'self'`, sin marcos ni objetos),
  `X-Frame-Options: DENY`, `nosniff` y permisos mínimos.
- Librerías locales fijadas (Chart.js 4.4.7 y jsPDF 4.2.1), sin CDN en tiempo de
  ejecución. Al actualizar un archivo de `assets/` hay que cambiar su `?v=` en
  `index.html` para evitar la caché `immutable`.
- El estado compartido (`#s=...`) y el guardado local se validan y acotan
  (longitud, número de gastos y montos) antes de renderizarse con `textContent`.

## Alcance y limitaciones

No incluye parafiscales del empleador, ICA, GMF, dividendos, impuesto al
patrimonio, ganancias ocasionales, cesantías, primas ni otros ingresos
extraordinarios. Los resultados son estimaciones y no reemplazan una asesoría
tributaria profesional. La aplicación no envía datos a ningún servidor.

## Estructura

```
index.html              Estructura de la página y formularios
styles.css              Diseño responsive y tema visual
app.js                  Motor de cálculo, gráfico, PDF y compartición
_headers                Cabeceras de seguridad y caché para Cloudflare
manifest.webmanifest    Manifiesto PWA (instalable)
sw.js                   Service worker: red primero, caché sin conexión
deploy.sh               Genera dist/ y publica en Cloudflare Pages
assets/vendor/          Chart.js y jsPDF locales
assets/fonts/           Montserrat y Work Sans (WOFF2)
assets/og-image.png     Imagen de vista previa para redes sociales
```

## Navegadores

Probada en Chromium actual. Usa APIs modernas de JavaScript (módulos no
requeridos), `Intl.NumberFormat`, `localStorage` y descarga de archivos; se
recomiendan versiones recientes de Chrome, Edge, Firefox y Safari.
