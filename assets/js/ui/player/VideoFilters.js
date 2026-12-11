/**
 * VideoFilters - visual effects for the video canvas, in one of two modes.
 *
 * CSS mode (playback, the default) is display-only: it never touches decoded
 * frame pixels, so screenshots and exports of a file stay clean.
 *  - Numeric adjustments, Warmth & Film LUT grades -> CSS `filter` + SVG defs
 *  - Creative FX (Pro-Mist halation, RGB Split, Retro VHS, Duotones, ...)
 *                                                  -> SVG filters via CSS
 *  - Scanlines / vignette                          -> pointer-events:none overlay
 *  - Pixelate                                      -> low-res overlay <canvas>
 *  - Psychedelic                                   -> CSS keyframe hue animation
 *
 * Canvas mode (camera, screenshots, exports) draws the exact same `url(#…)`
 * filters into the 2D context through `drawFrame` / `bakeInto`, so preview,
 * recording, screenshots and exports stay identical.
 */

// Inline SVG filter defs, injected once per document. Referenced from CSS and
// `ctx.filter` as `url(#id)` — GPU-composited by the browser.
const SVG_DEFS = `
<svg id="jj-fx-svg" width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true">
  <defs>
    <!-- Black Pro-Mist / Halation: blurs only bright highlights and screens them back over crisp footage -->
    <filter id="jj-fx-halation" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
      <feComponentTransfer in="SourceGraphic" result="bright">
        <feFuncR type="linear" slope="2.2" intercept="-0.85"/>
        <feFuncG type="linear" slope="2.0" intercept="-0.88"/>
        <feFuncB type="linear" slope="1.7" intercept="-0.90"/>
      </feComponentTransfer>
      <feGaussianBlur in="bright" stdDeviation="7" result="bloom"/>
      <feComponentTransfer in="bloom" result="softBloom">
        <feFuncR type="linear" slope="0.82"/>
        <feFuncG type="linear" slope="0.72"/>
        <feFuncB type="linear" slope="0.65"/>
      </feComponentTransfer>
      <feBlend in="SourceGraphic" in2="softBloom" mode="screen"/>
    </filter>

    <!-- Optical Chromatic / RGB Split: separates red & blue channels horizontally -->
    <filter id="jj-fx-chromatic" x="-4%" y="0%" width="108%" height="100%" color-interpolation-filters="sRGB">
      <feColorMatrix in="SourceGraphic" type="matrix"
        values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="rRaw"/>
      <feOffset in="rRaw" dx="-4.5" dy="0" result="rShift"/>
      <feColorMatrix in="SourceGraphic" type="matrix"
        values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="gStay"/>
      <feColorMatrix in="SourceGraphic" type="matrix"
        values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="bRaw"/>
      <feOffset in="bRaw" dx="4.5" dy="0" result="bShift"/>
      <feBlend in="rShift" in2="gStay" mode="screen" result="rg"/>
      <feBlend in="rg" in2="bShift" mode="screen"/>
    </filter>

    <!-- Retro VHS: subtle analog horizontal chroma bleed + warm tape fade -->
    <filter id="jj-fx-vhs" x="-3%" y="0%" width="106%" height="100%" color-interpolation-filters="sRGB">
      <feColorMatrix in="SourceGraphic" type="matrix"
        values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="vr"/>
      <feOffset in="vr" dx="2.5" dy="0" result="vrShift"/>
      <feColorMatrix in="SourceGraphic" type="matrix"
        values="0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0" result="vgb"/>
      <feBlend in="vrShift" in2="vgb" mode="screen" result="bleed"/>
      <feComponentTransfer in="bleed">
        <feFuncR type="table" tableValues="0.06 0.22 0.50 0.78 0.94"/>
        <feFuncG type="table" tableValues="0.07 0.23 0.50 0.76 0.92"/>
        <feFuncB type="table" tableValues="0.09 0.24 0.49 0.74 0.89"/>
      </feComponentTransfer>
    </filter>

    <!-- Editorial Duotone Sunset: deep plum shadows -> magenta -> coral -> warm gold -> cream -->
    <filter id="jj-fx-duo-sunset" color-interpolation-filters="sRGB">
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="0.09 0.58 0.95 1.00 1.00"/>
        <feFuncG type="table" tableValues="0.04 0.12 0.38 0.80 0.96"/>
        <feFuncB type="table" tableValues="0.18 0.44 0.34 0.40 0.84"/>
      </feComponentTransfer>
    </filter>

    <!-- Cyber Duotone: midnight navy -> cobalt -> electric cyan -> icy mint -->
    <filter id="jj-fx-duo-cyber" color-interpolation-filters="sRGB">
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="0.03 0.08 0.04 0.35 0.82"/>
        <feFuncG type="table" tableValues="0.04 0.20 0.68 0.95 1.00"/>
        <feFuncB type="table" tableValues="0.15 0.64 0.98 1.00 0.97"/>
      </feComponentTransfer>
    </filter>

    <!-- Cartoon / Cel-Ink: smooth flat cel colours multiplied with crisp ink outlines -->
    <filter id="jj-fx-cartoon" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="1.3" result="celBlur"/>
      <feColorMatrix in="celBlur" type="saturate" values="1.34" result="celSat"/>
      <feComponentTransfer in="celSat" result="celColor">
        <feFuncR type="table" tableValues="0.04 0.08 0.25 0.28 0.49 0.52 0.74 0.78 0.96 0.99"/>
        <feFuncG type="table" tableValues="0.04 0.08 0.25 0.28 0.49 0.52 0.74 0.78 0.96 0.99"/>
        <feFuncB type="table" tableValues="0.04 0.08 0.25 0.28 0.49 0.52 0.74 0.78 0.96 0.99"/>
      </feComponentTransfer>
      <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="cGray"/>
      <feGaussianBlur in="cGray" stdDeviation="0.6" result="cSoft"/>
      <feConvolveMatrix in="cSoft" order="3" preserveAlpha="true"
        kernelMatrix="-1 -1 -1  -1 8 -1  -1 -1 -1" result="cEdge"/>
      <feComponentTransfer in="cEdge" result="cInk">
        <feFuncR type="linear" slope="-2.4" intercept="1.14"/>
        <feFuncG type="linear" slope="-2.4" intercept="1.14"/>
        <feFuncB type="linear" slope="-2.4" intercept="1.14"/>
      </feComponentTransfer>
      <feBlend in="celColor" in2="cInk" mode="multiply"/>
    </filter>

    <!-- Oil Paint / Impasto: morphological pigment blobs with directional brushstroke smear -->
    <filter id="jj-fx-oilpaint" x="-3%" y="-3%" width="106%" height="106%" color-interpolation-filters="sRGB">
      <feMorphology in="SourceGraphic" operator="dilate" radius="2" result="oDil"/>
      <feMorphology in="oDil" operator="erode" radius="1.4" result="oBlob"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.055 0.16" numOctaves="2" seed="7" result="oTex"/>
      <feDisplacementMap in="oBlob" in2="oTex" scale="5" xChannelSelector="R" yChannelSelector="G" result="oPaint"/>
      <feColorMatrix in="oPaint" type="saturate" values="1.28" result="oRich"/>
      <feComponentTransfer in="oRich">
        <feFuncR type="table" tableValues="0.02 0.12 0.27 0.43 0.58 0.73 0.86 0.96 1.00"/>
        <feFuncG type="table" tableValues="0.02 0.11 0.25 0.41 0.56 0.71 0.84 0.95 0.99"/>
        <feFuncB type="table" tableValues="0.03 0.12 0.24 0.39 0.53 0.67 0.81 0.92 0.98"/>
      </feComponentTransfer>
    </filter>

    <!-- Watercolor Wash: soft bleeding pigment edges on airy lifted cold-press paper -->
    <filter id="jj-fx-watercolor" x="-3%" y="-3%" width="106%" height="106%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" result="wBlur"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="3" result="wNoise"/>
      <feDisplacementMap in="wBlur" in2="wNoise" scale="5.5" xChannelSelector="R" yChannelSelector="G" result="wBleed"/>
      <feColorMatrix in="wBleed" type="saturate" values="1.18" result="wSat"/>
      <feComponentTransfer in="wSat" result="wWash">
        <feFuncR type="table" tableValues="0.11 0.24 0.38 0.52 0.66 0.79 0.89 0.96 1.00"/>
        <feFuncG type="table" tableValues="0.10 0.23 0.37 0.51 0.65 0.78 0.88 0.96 0.99"/>
        <feFuncB type="table" tableValues="0.13 0.26 0.40 0.54 0.67 0.79 0.89 0.96 1.00"/>
      </feComponentTransfer>
      <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="wGray"/>
      <feGaussianBlur in="wGray" stdDeviation="0.8" result="wSoft"/>
      <feConvolveMatrix in="wSoft" order="3" preserveAlpha="true"
        kernelMatrix="-1 -1 -1  -1 8 -1  -1 -1 -1" result="wEdge"/>
      <feComponentTransfer in="wEdge" result="wPool">
        <feFuncR type="linear" slope="-1.1" intercept="1.05"/>
        <feFuncG type="linear" slope="-1.2" intercept="1.05"/>
        <feFuncB type="linear" slope="-0.95" intercept="1.05"/>
      </feComponentTransfer>
      <feBlend in="wWash" in2="wPool" mode="multiply"/>
    </filter>

    <!-- Pencil Sketch: Color-Dodge graphite shading on warm cream sketch paper -->
    <filter id="jj-fx-sketch" color-interpolation-filters="sRGB">
      <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="sGray"/>
      <feComponentTransfer in="sGray" result="sInv">
        <feFuncR type="linear" slope="-1" intercept="1"/>
        <feFuncG type="linear" slope="-1" intercept="1"/>
        <feFuncB type="linear" slope="-1" intercept="1"/>
      </feComponentTransfer>
      <feGaussianBlur in="sInv" stdDeviation="4.5" result="sBlur"/>
      <feBlend in="sGray" in2="sBlur" mode="color-dodge" result="sDodge"/>
      <feComponentTransfer in="sDodge" result="sLead">
        <feFuncR type="table" tableValues="0.13 0.19 0.31 0.47 0.64 0.80 0.92 0.97 0.98"/>
        <feFuncG type="table" tableValues="0.12 0.18 0.30 0.46 0.63 0.78 0.90 0.95 0.96"/>
        <feFuncB type="table" tableValues="0.11 0.16 0.27 0.42 0.58 0.73 0.85 0.91 0.92"/>
      </feComponentTransfer>
    </filter>

    <!-- Manga Ink: crisp B&W 3-tone screen values with bold Japanese ink linework -->
    <filter id="jj-fx-manga" color-interpolation-filters="sRGB">
      <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="mGray"/>
      <feGaussianBlur in="mGray" stdDeviation="0.7" result="mSoft"/>
      <feComponentTransfer in="mSoft" result="mTone">
        <feFuncR type="discrete" tableValues="0.06 0.56 0.97"/>
        <feFuncG type="discrete" tableValues="0.06 0.57 0.97"/>
        <feFuncB type="discrete" tableValues="0.08 0.60 0.98"/>
      </feComponentTransfer>
      <feConvolveMatrix in="mSoft" order="3" preserveAlpha="true"
        kernelMatrix="-1 -1 -1  -1 8 -1  -1 -1 -1" result="mEdge"/>
      <feComponentTransfer in="mEdge" result="mInk">
        <feFuncR type="linear" slope="-3.0" intercept="1.16"/>
        <feFuncG type="linear" slope="-3.0" intercept="1.16"/>
        <feFuncB type="linear" slope="-3.0" intercept="1.16"/>
      </feComponentTransfer>
      <feBlend in="mTone" in2="mInk" mode="multiply"/>
    </filter>

    <!-- Pop-Art Comic: vivid Warhol/Lichtenstein screen-print blocks with heavy ink outlines -->
    <filter id="jj-fx-popart" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceGraphic" stdDeviation="0.9" result="pBlur"/>
      <feColorMatrix in="pBlur" type="saturate" values="1.85" result="pSat"/>
      <feComponentTransfer in="pSat" result="pColor">
        <feFuncR type="discrete" tableValues="0.06 0.38 0.74 0.99"/>
        <feFuncG type="discrete" tableValues="0.05 0.36 0.72 0.98"/>
        <feFuncB type="discrete" tableValues="0.10 0.42 0.76 0.99"/>
      </feComponentTransfer>
      <feColorMatrix in="SourceGraphic" type="saturate" values="0" result="pGray"/>
      <feGaussianBlur in="pGray" stdDeviation="0.6" result="pSoft"/>
      <feConvolveMatrix in="pSoft" order="3" preserveAlpha="true"
        kernelMatrix="-1 -1 -1  -1 8 -1  -1 -1 -1" result="pEdge"/>
      <feComponentTransfer in="pEdge" result="pInk">
        <feFuncR type="linear" slope="-2.8" intercept="1.16"/>
        <feFuncG type="linear" slope="-2.8" intercept="1.16"/>
        <feFuncB type="linear" slope="-2.8" intercept="1.16"/>
      </feComponentTransfer>
      <feBlend in="pColor" in2="pInk" mode="multiply"/>
    </filter>

    <!-- Risograph editorial print: crisp 5-step ink quantization -->
    <filter id="jj-fx-risograph" color-interpolation-filters="sRGB">
      <feComponentTransfer>
        <feFuncR type="discrete" tableValues="0.06 0.28 0.56 0.82 0.98"/>
        <feFuncG type="discrete" tableValues="0.05 0.25 0.52 0.79 0.96"/>
        <feFuncB type="discrete" tableValues="0.10 0.30 0.55 0.80 0.95"/>
      </feComponentTransfer>
    </filter>

    <filter id="jj-fx-posterize" color-interpolation-filters="sRGB">
      <feComponentTransfer>
        <feFuncR type="discrete" tableValues="0 0.25 0.5 0.75 1"/>
        <feFuncG type="discrete" tableValues="0 0.25 0.5 0.75 1"/>
        <feFuncB type="discrete" tableValues="0 0.25 0.5 0.75 1"/>
      </feComponentTransfer>
    </filter>
    <filter id="jj-fx-robot" color-interpolation-filters="sRGB">
      <feConvolveMatrix order="3" preserveAlpha="true"
        kernelMatrix="0 -1 0  -1 4 -1  0 -1 0"/>
      <feComponentTransfer>
        <feFuncR type="linear" slope="3"/>
        <feFuncG type="linear" slope="3"/>
        <feFuncB type="linear" slope="3"/>
      </feComponentTransfer>
      <feColorMatrix type="matrix"
        values="0 0 0 0 0   1 1 1 0 0   0.1 0.1 0.1 0 0   0 0 0 1 0"/>
    </filter>
    <filter id="jj-fx-matrix" color-interpolation-filters="sRGB">
      <feColorMatrix type="matrix"
        values="0 0 0 0 0   0.35 0.6 0.15 0 0   0 0 0 0 0   0 0 0 1 0"/>
    </filter>
    <filter id="jj-fx-emboss" color-interpolation-filters="sRGB">
      <feConvolveMatrix order="3" preserveAlpha="true" bias="0.5"
        kernelMatrix="-2 -1 0  -1 1 1  0 1 2"/>
    </filter>
    <filter id="jj-fx-thermal" color-interpolation-filters="sRGB">
      <feColorMatrix type="saturate" values="0"/>
      <feComponentTransfer>
        <feFuncR type="table" tableValues="0 0 0.4 0.8 1 1 1"/>
        <feFuncG type="table" tableValues="0 0.1 0.4 0.7 0.6 0.3 0.9"/>
        <feFuncB type="table" tableValues="0.3 0.7 1 0.5 0.1 0 0.2"/>
      </feComponentTransfer>
    </filter>
  </defs>
</svg>`;

/**
 * Creative FX definitions. `css` tokens are appended to the CSS / canvas filter.
 * Legacy keys (dreamy, comic, vaporwave, robot, emboss, negative) stay defined
 * for backwards compatibility and affordability tests; CREATIVE_FX_ORDER picks
 * the curated 12 displayed in Magic Studio.
 */
const EFFECTS = {
    // Art & Paint styles
    cartoon:        { label: 'Cartoon',      icon: '💥', css: ['url(#jj-fx-cartoon)', 'contrast(1.04)'] },
    oilpaint:       { label: 'Oil Paint',    icon: '🖌️', css: ['url(#jj-fx-oilpaint)'] },
    watercolor:     { label: 'Watercolor',   icon: '🎨', css: ['url(#jj-fx-watercolor)'] },
    sketch:         { label: 'Pencil Sketch',icon: '✏️', css: ['url(#jj-fx-sketch)'] },
    manga:          { label: 'Manga Ink',    icon: '🇯🇵', css: ['url(#jj-fx-manga)'] },
    popart:         { label: 'Pop-Art',      icon: '⚡', css: ['url(#jj-fx-popart)', 'contrast(1.06)'] },
    // Cinema, Optics & Retro FX
    halation:       { label: 'Pro-Mist',    icon: '✨', css: ['url(#jj-fx-halation)', 'contrast(1.03)'] },
    chromatic:      { label: 'RGB Split',   icon: '🌈', css: ['url(#jj-fx-chromatic)', 'saturate(1.12)'] },
    vhs:            { label: 'Retro VHS',   icon: '📼', css: ['url(#jj-fx-vhs)', 'saturate(0.92)'], overlay: 'scanlines' },
    duotone_sunset: { label: 'Sunset Duo',  icon: '🌇', css: ['url(#jj-fx-duo-sunset)', 'contrast(1.08)'] },
    duotone_cyber:  { label: 'Cyber Duo',   icon: '🧊', css: ['url(#jj-fx-duo-cyber)', 'contrast(1.1)'] },
    risograph:      { label: 'Risograph',   icon: '🖨️', css: ['url(#jj-fx-risograph)', 'saturate(1.35)', 'contrast(1.08)'] },
    noir:           { label: 'Film Noir',   icon: '🎬', css: ['grayscale(1)', 'contrast(1.42)', 'brightness(0.96)'], overlay: 'vignette' },
    crt:            { label: 'CRT Arcade',  icon: '📺', css: ['contrast(1.18)', 'saturate(1.28)'], overlay: 'scanlines' },
    pixelate:       { label: '8-Bit Pixel', icon: '🟦', css: [], pixelate: 14 },
    thermal:        { label: 'Thermal IR',  icon: '🌡️', css: ['url(#jj-fx-thermal)'] },
    matrix:         { label: 'Matrix',      icon: '💚', css: ['url(#jj-fx-matrix)', 'contrast(1.25)', 'brightness(1.1)'], overlay: 'scanlines' },
    psychedelic:    { label: 'Acid Flow',   icon: '🌀', css: [], psychedelic: true },
    // Legacy aliases & utility FX (retained for compatibility and probe tests)
    dreamy:         { label: 'Dreamy',      icon: '✨', css: ['url(#jj-fx-halation)'] },
    comic:          { label: 'Comic',       icon: '💥', css: ['url(#jj-fx-posterize)', 'saturate(1.6)', 'contrast(1.1)'] },
    vaporwave:      { label: 'Vaporwave',   icon: '🌆', css: ['url(#jj-fx-duo-cyber)', 'saturate(1.15)'] },
    robot:          { label: 'Robot',       icon: '🤖', css: ['url(#jj-fx-robot)', 'contrast(1.4)'], overlay: 'scanlines' },
    emboss:         { label: 'Metal',       icon: '🪙', css: ['url(#jj-fx-emboss)'] },
    negative:       { label: 'Negative',    icon: '🔀', css: ['invert(1)'] },
};

/** Style-grouped Creative FX packs shown in Magic Studio's Looks tab. */
export const CREATIVE_FX_PACKS = {
    art:    { label: '🎨 Art & Paint',     items: ['cartoon', 'oilpaint', 'watercolor', 'sketch', 'manga', 'popart'] },
    optics: { label: '✨ Cinema & Optics', items: ['halation', 'chromatic', 'duotone_sunset', 'duotone_cyber', 'risograph', 'noir'] },
    retro:  { label: '⚡ Retro & Glitch',  items: ['vhs', 'crt', 'pixelate', 'thermal', 'matrix', 'psychedelic'] },
};

/** All 18 curated Creative FX displayed across the Looks tab packs. */
export const CREATIVE_FX_ORDER = Object.values(CREATIVE_FX_PACKS).flatMap(p => p.items);

/**
 * Film-stock & trending Colour Grades: each combines a 3x5 colour matrix `m`
 * with optional 9-point per-channel non-linear tone curves `curve` (R/G/B
 * tables for `<feComponentTransfer type="table">`).
 *
 * Adding per-channel 1D LUT curves lets each grade deliver authentic lifted
 * matte blacks, filmic S-curve contrast, highlight roll-off and true
 * shadow/highlight split-toning in a single GPU SVG filter pass.
 */
const IDENTITY_CURVE = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];

export const GRADES = {
    portra: {
        label: '🎞️ Portra 400',
        m: [1.06, 0.04, -0.02, 0, 0.01, 0.01, 1.01, 0.01, 0, 0.01, -0.02, 0.03, 0.94, 0, 0.01],
        curve: {
            r: [0.045, 0.155, 0.285, 0.42, 0.545, 0.675, 0.795, 0.905, 0.985],
            g: [0.04, 0.145, 0.27, 0.405, 0.53, 0.66, 0.78, 0.895, 0.975],
            b: [0.05, 0.145, 0.255, 0.38, 0.50, 0.625, 0.745, 0.865, 0.955],
        },
    },
    cinestill: {
        label: '🌃 CineStill 800T',
        m: [1.08, -0.04, -0.03, 0, -0.01, -0.02, 1.02, 0.03, 0, 0, -0.05, 0.08, 1.04, 0, 0.02],
        curve: {
            r: [0.015, 0.105, 0.23, 0.38, 0.53, 0.68, 0.82, 0.935, 1.00],
            g: [0.05, 0.145, 0.265, 0.395, 0.52, 0.645, 0.765, 0.88, 0.96],
            b: [0.10, 0.20, 0.315, 0.42, 0.515, 0.61, 0.71, 0.815, 0.905],
        },
    },
    chrome: {
        label: '📷 Fuji Chrome',
        m: [1.05, -0.03, 0, 0, 0, 0.02, 0.93, 0.04, 0, 0, 0.02, 0.06, 0.88, 0, 0.01],
        curve: {
            r: [0.02, 0.10, 0.225, 0.375, 0.525, 0.675, 0.81, 0.915, 0.98],
            g: [0.025, 0.105, 0.23, 0.375, 0.52, 0.665, 0.795, 0.905, 0.975],
            b: [0.035, 0.115, 0.235, 0.37, 0.505, 0.64, 0.765, 0.875, 0.95],
        },
    },
    cinematic: {
        label: '🎬 Teal & Orange',
        m: [1.15, -0.06, -0.04, 0, -0.02, -0.03, 1.03, 0.02, 0, -0.01, -0.07, 0.07, 0.96, 0, 0.03],
        curve: {
            r: [0.00, 0.085, 0.22, 0.385, 0.545, 0.70, 0.835, 0.94, 1.00],
            g: [0.03, 0.12, 0.24, 0.38, 0.515, 0.65, 0.775, 0.885, 0.965],
            b: [0.075, 0.175, 0.285, 0.39, 0.49, 0.59, 0.69, 0.795, 0.89],
        },
    },
    oldmoney: {
        label: '🥂 Old Money',
        m: [0.98, 0.08, -0.02, 0, 0.01, 0.04, 0.93, 0.02, 0, 0, 0.02, 0.06, 0.80, 0, 0],
        curve: {
            r: [0.055, 0.15, 0.27, 0.405, 0.535, 0.665, 0.785, 0.895, 0.97],
            g: [0.04, 0.13, 0.245, 0.38, 0.51, 0.64, 0.76, 0.875, 0.955],
            b: [0.025, 0.105, 0.215, 0.34, 0.465, 0.59, 0.71, 0.825, 0.91],
        },
    },
    golden: {
        label: '🌅 Golden Hour',
        m: [1.12, 0.06, -0.02, 0, 0.02, 0.03, 1.02, -0.01, 0, 0.01, -0.02, 0.02, 0.80, 0, -0.01],
        curve: {
            r: [0.035, 0.15, 0.29, 0.435, 0.57, 0.70, 0.82, 0.925, 1.00],
            g: [0.025, 0.13, 0.26, 0.395, 0.525, 0.655, 0.775, 0.89, 0.975],
            b: [0.02, 0.10, 0.21, 0.33, 0.45, 0.57, 0.69, 0.81, 0.91],
        },
    },
    disposable: {
        label: '📸 90s Disposable',
        m: [0.96, 0.06, 0.02, 0, 0.01, 0.03, 0.98, 0.02, 0, 0.02, 0.02, 0.06, 0.84, 0, 0.02],
        curve: {
            r: [0.06, 0.165, 0.28, 0.405, 0.525, 0.65, 0.77, 0.875, 0.955],
            g: [0.075, 0.18, 0.295, 0.415, 0.535, 0.655, 0.77, 0.87, 0.945],
            b: [0.055, 0.155, 0.265, 0.38, 0.495, 0.61, 0.725, 0.83, 0.91],
        },
    },
    tokyo: {
        label: '🪩 Tokyo Neon',
        m: [1.08, -0.06, 0.08, 0, -0.01, -0.04, 0.98, 0.08, 0, -0.01, 0.04, 0.04, 1.12, 0, 0.02],
        curve: {
            r: [0.045, 0.115, 0.23, 0.375, 0.525, 0.68, 0.82, 0.93, 1.00],
            g: [0.015, 0.095, 0.22, 0.37, 0.52, 0.67, 0.805, 0.915, 0.985],
            b: [0.11, 0.205, 0.32, 0.45, 0.575, 0.70, 0.82, 0.92, 0.99],
        },
    },
    mediterranean: {
        label: '🌊 Sun & Sea',
        m: [1.10, -0.02, -0.02, 0, 0.01, 0.01, 1.06, 0.02, 0, 0.01, -0.04, 0.06, 1.06, 0, 0.01],
        curve: {
            r: [0.02, 0.125, 0.265, 0.41, 0.55, 0.685, 0.81, 0.92, 0.995],
            g: [0.025, 0.13, 0.265, 0.405, 0.54, 0.675, 0.80, 0.915, 0.995],
            b: [0.03, 0.14, 0.275, 0.415, 0.545, 0.675, 0.795, 0.905, 0.985],
        },
    },
    bleach: {
        label: '⚡ Bleach Bypass',
        m: [0.76, 0.22, 0.06, 0, -0.03, 0.18, 0.74, 0.08, 0, -0.03, 0.16, 0.22, 0.66, 0, -0.02],
        curve: {
            r: [0.00, 0.06, 0.19, 0.36, 0.53, 0.70, 0.85, 0.955, 1.00],
            g: [0.00, 0.065, 0.195, 0.36, 0.525, 0.695, 0.845, 0.95, 1.00],
            b: [0.01, 0.075, 0.205, 0.365, 0.525, 0.685, 0.835, 0.94, 0.995],
        },
    },
    dreamcore: {
        label: '🌸 Dreamcore',
        m: [0.96, 0.08, 0.06, 0, 0.03, 0.04, 0.90, 0.08, 0, 0.02, 0.06, 0.06, 0.98, 0, 0.04],
        curve: {
            r: [0.085, 0.195, 0.315, 0.44, 0.56, 0.68, 0.795, 0.90, 0.98],
            g: [0.065, 0.17, 0.29, 0.415, 0.535, 0.66, 0.78, 0.89, 0.975],
            b: [0.10, 0.205, 0.32, 0.44, 0.555, 0.675, 0.79, 0.895, 0.98],
        },
    },
    leica: {
        label: '🖤 Leica B&W',
        m: [0.42, 0.54, 0.08, 0, -0.02, 0.40, 0.54, 0.08, 0, -0.02, 0.38, 0.54, 0.12, 0, -0.01],
        curve: {
            r: [0.00, 0.065, 0.185, 0.355, 0.53, 0.705, 0.855, 0.955, 1.00],
            g: [0.00, 0.065, 0.185, 0.355, 0.53, 0.705, 0.855, 0.955, 1.00],
            b: [0.01, 0.075, 0.195, 0.36, 0.53, 0.70, 0.845, 0.95, 0.995],
        },
    },
};

/** Legacy grade keys mapped to their upgraded film-stock equivalents. */
const LEGACY_GRADE_ALIASES = {
    rose: 'dreamcore',
    blush: 'portra',
    film: 'portra',
    moonlight: 'cinestill',
    pastel: 'dreamcore',
    lavender: 'tokyo',
    kodak: 'portra',
    vintage: 'disposable',
    silver: 'leica',
    pop: 'mediterranean',
};

/**
 * Curated 1-tap Signature Looks: each pairs a film-stock grade with optical
 * finishes and/or a subtle Creative FX for instant editorial results.
 */
export const SIGNATURE_LOOKS = {
    // Art & Paint 1-tap recipes
    studioCartoon:  { label: '💥 Studio Cartoon', grade: 'mediterranean', intensity: 65,  effect: 'cartoon',    finishes: [] },
    oilCanvas:      { label: '🖌️ Oil Canvas',     grade: 'oldmoney',      intensity: 70,  effect: 'oilpaint',   finishes: ['canvas'] },
    watercolorWash: { label: '🎨 Watercolor',     grade: 'dreamcore',     intensity: 65,  effect: 'watercolor', finishes: ['paper'] },
    sketchbook:     { label: '✏️ Sketchbook',     grade: null,            intensity: 100, effect: 'sketch',     finishes: ['paper'] },
    mangaPanel:     { label: '🇯🇵 Manga Panel',   grade: null,            intensity: 100, effect: 'manga',      finishes: ['halftone'] },
    popComic:       { label: '⚡ Pop Comic',      grade: 'mediterranean', intensity: 80,  effect: 'popart',     finishes: ['halftone'] },
    // Film & Cinema 1-tap recipes
    portra400:      { label: '🎞️ Portra 400',     grade: 'portra',        intensity: 100, effect: null,         finishes: ['grain', 'vignette'] },
    cinestill800:   { label: '🌃 CineStill 800T', grade: 'cinestill',     intensity: 100, effect: 'halation',   finishes: ['grain'] },
    tape90s:        { label: '📼 90s Tape',       grade: 'disposable',    intensity: 95,  effect: 'vhs',        finishes: ['dust'] },
    goldenDream:    { label: '☀️ Golden Dream',   grade: 'golden',        intensity: 95,  effect: 'halation',   finishes: ['flare'] },
    leicaNoir:      { label: '🖤 Leica Noir',     grade: 'leica',         intensity: 100, effect: null,         finishes: ['grain', 'vignette'] },
    tokyoNight:     { label: '🪩 Tokyo Night',    grade: 'tokyo',         intensity: 100, effect: 'chromatic',  finishes: ['leak'] },
    oldMoney:       { label: '🥂 Old Money',      grade: 'oldmoney',      intensity: 100, effect: null,         finishes: ['promist', 'vignette'] },
    dreamcore:      { label: '🌸 Dreamcore',      grade: 'dreamcore',     intensity: 95,  effect: 'halation',   finishes: ['promist', 'leak'] },
};

/** Style-grouped Signature Look packs shown in Magic Studio's Looks tab. */
export const SIGNATURE_LOOK_PACKS = {
    art:  { label: '🎨 Art & Paint',   items: ['studioCartoon', 'oilCanvas', 'watercolorWash', 'sketchbook', 'mangaPanel', 'popComic'] },
    film: { label: '🎞️ Film & Cinema', items: ['portra400', 'cinestill800', 'tape90s', 'goldenDream', 'leicaNoir', 'tokyoNight', 'oldMoney', 'dreamcore'] },
};

const IDENTITY_ROWS = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0];

/**
 * Resolve a grade key (supporting legacy aliases).
 * @param {string|null} key
 * @returns {string|null}
 */
export function resolveGradeKey(key) {
    if (!key) return null;
    if (GRADES[key]) return key;
    return LEGACY_GRADE_ALIASES[key] || null;
}

/**
 * The full matrix for a grade at an intensity, as an feColorMatrix `values`.
 * Intensity blends from the identity, so 50% is half-way there.
 * @param {string} key
 * @param {number} intensity - 0-100
 */
export function gradeMatrix(key, intensity = 100) {
    const resolved = resolveGradeKey(key);
    const m = (resolved && GRADES[resolved]?.m) || IDENTITY_ROWS;
    const k = Math.max(0, Math.min(100, intensity)) / 100;
    const rows = m.map((v, i) => +(IDENTITY_ROWS[i] + (v - IDENTITY_ROWS[i]) * k).toFixed(4));
    return [...rows, 0, 0, 0, 1, 0].join(' ');
}

/**
 * Per-channel 1D LUT curve tables for a grade at an intensity (0-100), or null.
 * @param {string} key
 * @param {number} intensity - 0-100
 * @returns {{r: string, g: string, b: string}|null}
 */
export function gradeCurve(key, intensity = 100) {
    const resolved = resolveGradeKey(key);
    const curve = resolved ? GRADES[resolved]?.curve : null;
    if (!curve) return null;
    const k = Math.max(0, Math.min(100, intensity)) / 100;
    const blend = arr => arr.map((v, i) => +(IDENTITY_CURVE[i] + (v - IDENTITY_CURVE[i]) * k).toFixed(4)).join(' ');
    return { r: blend(curve.r), g: blend(curve.g), b: blend(curve.b) };
}

/**
 * Colour-temperature matrix for Warmth slider (-100 cool to +100 warm).
 * @param {number} temp - -100..100
 */
export function temperatureMatrix(temp) {
    const t = Math.max(-100, Math.min(100, Number(temp) || 0)) / 100;
    const r = +(1 + t * 0.16).toFixed(4);
    const g = +(1 + t * 0.03).toFixed(4);
    const b = +(1 - t * 0.18).toFixed(4);
    const ro = +(t * 0.025).toFixed(4);
    const bo = +(-t * 0.025).toFixed(4);
    return `${r} 0 0 0 ${ro} 0 ${g} 0 0 0 0 0 ${b} 0 ${bo} 0 0 0 1 0`;
}

/**
 * Effects built on a per-pixel convolution that can stall software renderers.
 */
const HEAVY_EFFECTS = new Set(['robot', 'emboss', 'cartoon', 'oilpaint', 'watercolor', 'sketch', 'manga', 'popart']);

/** A baked effect may take this much of a frame before it is judged too slow. */
const BAKE_BUDGET_MS = 8;
const BAKE_PROBE_FRAMES = 24;
const BAKE_PROBE_WARMUP = 6;
const SCANLINE_CYCLE = 4;
const DEFAULT_PIXELATE_SIZE = 14;
const MIN_PIXELATE_SIZE = 4;
const MAX_PIXELATE_SIZE = 80;

export class VideoFilters {
    /**
     * @param {Object} player - the CorePlayer (needs .canvas, .container, frame hook)
     */
    constructor(player) {
        if (player && player.tagName === 'CANVAS') {
            this.canvas = player;
            this.player = null;
        } else {
            this.player = player;
            this.canvas = player?.canvas || null;
        }

        this.brightness = 100;
        this.contrast = 100;
        this.saturation = 100;
        this.temperature = 0; // -100 cool .. +100 warm
        this.sepia = 0;
        this.grayscale = 0;
        this.hueRotate = 0;
        this.blur = 0;      // px
        this.invert = 0;    // 0-100
        this.effect = null; // key of EFFECTS or null
        this.pixelateSize = DEFAULT_PIXELATE_SIZE; // block size in px for 8-Bit Pixel
        this.grade = null;  // key of GRADES or null
        this.gradeIntensity = 100;
        /** Temporarily bypasses rendering for hold-to-compare without altering state. */
        this.bypass = false;

        this.presets = {
            'reset': { brightness: 100, contrast: 100, saturation: 100, temperature: 0, sepia: 0, grayscale: 0, hueRotate: 0 },
            'night': { brightness: 80, contrast: 110, saturation: 80, temperature: -10, sepia: 20, grayscale: 0, hueRotate: 0 },
            'vivid': { brightness: 105, contrast: 120, saturation: 140, temperature: 0, sepia: 0, grayscale: 0, hueRotate: 0 },
            'grayscale': { brightness: 100, contrast: 100, saturation: 0, temperature: 0, sepia: 0, grayscale: 100, hueRotate: 0 },
            'sepia': { brightness: 100, contrast: 100, saturation: 100, temperature: 20, sepia: 100, grayscale: 0, hueRotate: 0 },
            'cool': { brightness: 100, contrast: 105, saturation: 110, temperature: -35, sepia: 0, grayscale: 0, hueRotate: 180 },
            'warm': { brightness: 105, contrast: 105, saturation: 110, temperature: 30, sepia: 15, grayscale: 0, hueRotate: 0 },
        };

        this.effects = EFFECTS;
        this.grades = GRADES;

        this.canvasMode = false;
        this._bakeUnaffordable = new Set();
        this._bakeProbe = null;
        this.onBakeFallback = null;
        this._pixelBuffer = null;
        this._scanlines = null;

        this._ensureSvgDefs();
        this._ensureFx();
    }

    setCanvasMode(enabled) {
        const on = !!enabled;
        if (on === this.canvasMode) return;
        this.canvasMode = on;
        if (on) this._startBakeProbe();
        this._apply();
    }

    /** Temporarily show the raw ungraded frame while holding "Compare". @param {boolean} on */
    setBypass(on) {
        const next = !!on;
        if (next === this.bypass) return;
        this.bypass = next;
        this._apply();
        this.player?.redraw?.();
    }

    // --- numeric setters -------------------------------------------------
    setBrightness(v) { this.brightness = this._clamp(v, 0, 200); this._apply(); }
    setContrast(v) { this.contrast = this._clamp(v, 0, 200); this._apply(); }
    setSaturation(v) { this.saturation = this._clamp(v, 0, 200); this._apply(); }
    setTemperature(v) { this.temperature = this._clamp(v, -100, 100); this._apply(); }
    setBlur(v) { this.blur = this._clamp(v, 0, 20); this._apply(); }
    setInvert(v) { this.invert = this._clamp(v, 0, 100); this._apply(); }

    _clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, Number(v) || 0)); }

    // --- presets / effects ----------------------------------------------
    applyPreset(presetName) {
        const preset = this.presets[presetName];
        if (!preset) return;
        this.brightness = preset.brightness;
        this.contrast = preset.contrast;
        this.saturation = preset.saturation;
        this.temperature = preset.temperature ?? 0;
        this.sepia = preset.sepia;
        this.grayscale = preset.grayscale;
        this.hueRotate = preset.hueRotate;
        this._apply();
    }

    /** Toggle a Creative FX. Passing the currently-active effect clears it. */
    applyEffect(name) {
        if (!this.effects[name]) return;
        this.effect = (this.effect === name) ? null : name;
        this._startBakeProbe();
        this._apply();
    }

    /** Set a Creative FX explicitly (or null to clear), without toggling. */
    setEffect(name) {
        this.effect = (name && this.effects[name]) ? name : null;
        this._startBakeProbe();
        this._apply();
    }

    /**
     * Pick a colour grade, or pass the current one (or null) to clear it.
     * @param {string|null} name
     */
    setGrade(name) {
        const resolved = resolveGradeKey(name);
        this.grade = (resolved && this.grade !== resolved) ? resolved : null;
        this._apply();
    }

    /** Set a colour grade explicitly without toggling. @param {string|null} name */
    applyGrade(name) {
        this.grade = resolveGradeKey(name);
        this._apply();
    }

    /** @param {number} v - 0-100 */
    setGradeIntensity(v) { this.gradeIntensity = this._clamp(v, 0, 100); this._apply(); }

    /** Block size (px) for the 8-Bit Pixel effect. @param {number} v */
    setPixelateSize(v) {
        this.pixelateSize = Math.round(this._clamp(v, MIN_PIXELATE_SIZE, MAX_PIXELATE_SIZE));
        this._apply();
        this.player?.redraw?.();
    }

    reset() {
        this.brightness = 100; this.contrast = 100; this.saturation = 100;
        this.temperature = 0;
        this.sepia = 0; this.grayscale = 0; this.hueRotate = 0;
        this.blur = 0; this.invert = 0; this.effect = null;
        this.pixelateSize = DEFAULT_PIXELATE_SIZE;
        this.grade = null; this.gradeIntensity = 100; this.bypass = false;
        this._apply();
    }

    getState() {
        return {
            brightness: this.brightness, contrast: this.contrast, saturation: this.saturation,
            temperature: this.temperature,
            sepia: this.sepia, grayscale: this.grayscale, hueRotate: this.hueRotate,
            blur: this.blur, invert: this.invert, effect: this.effect,
            pixelateSize: this.pixelateSize,
            grade: this.grade, gradeIntensity: this.gradeIntensity,
        };
    }

    setState(state) {
        if (!state) return;
        this.brightness = state.brightness ?? 100;
        this.contrast = state.contrast ?? 100;
        this.saturation = state.saturation ?? 100;
        this.temperature = state.temperature ?? 0;
        this.sepia = state.sepia ?? 0;
        this.grayscale = state.grayscale ?? 0;
        this.hueRotate = state.hueRotate ?? 0;
        this.blur = state.blur ?? 0;
        this.invert = state.invert ?? 0;
        this.effect = (state.effect && this.effects[state.effect]) ? state.effect : null;
        this.pixelateSize = Math.round(this._clamp(state.pixelateSize ?? DEFAULT_PIXELATE_SIZE, MIN_PIXELATE_SIZE, MAX_PIXELATE_SIZE));
        this.grade = resolveGradeKey(state.grade);
        this.gradeIntensity = state.gradeIntensity ?? 100;
        this._apply();
    }

    isActive() {
        return this.brightness !== 100 || this.contrast !== 100 || this.saturation !== 100 ||
            this.temperature !== 0 || this.sepia !== 0 || this.grayscale !== 0 || this.hueRotate !== 0 ||
            this.blur !== 0 || this.invert !== 0 || this.effect !== null || this.grade !== null;
    }

    // --- rendering -------------------------------------------------------

    /** @private */
    _adjustmentTokens() {
        const tokens = [];
        const grade = this._gradeToken();
        if (grade) tokens.push(grade);
        const temp = this._temperatureToken();
        if (temp) tokens.push(temp);
        if (this.brightness !== 100) tokens.push(`brightness(${this.brightness / 100})`);
        if (this.contrast !== 100) tokens.push(`contrast(${this.contrast / 100})`);
        if (this.saturation !== 100) tokens.push(`saturate(${this.saturation / 100})`);
        if (this.sepia > 0) tokens.push(`sepia(${this.sepia / 100})`);
        if (this.grayscale > 0) tokens.push(`grayscale(${this.grayscale / 100})`);
        if (this.hueRotate !== 0) tokens.push(`hue-rotate(${this.hueRotate}deg)`);
        if (this.blur > 0) tokens.push(`blur(${this.blur}px)`);
        if (this.invert > 0) tokens.push(`invert(${this.invert / 100})`);
        return tokens;
    }

    _apply() {
        this.player?.announce?.filters();
        if (!this.canvas) return;

        if (this.bypass) {
            if (this._overlay) this._overlay.className = 'jellyjump-fx-overlay';
            this._setPixelate(0);
            this.canvas.classList.remove('jj-fx-psychedelic');
            this.canvas.style.filter = 'none';
            return;
        }

        const eff = this.effect ? this.effects[this.effect] : null;
        const cssEff = this.canvasMode
            ? (this.effect && this._bakeUnaffordable.has(this.effect) ? eff : null)
            : eff;

        if (this._overlay) {
            this._overlay.className = 'jellyjump-fx-overlay' + (cssEff?.overlay ? ` fx-${cssEff.overlay}` : '');
        }
        this._setPixelate(cssEff?.pixelate ? this.pixelateSize : 0);

        if (cssEff?.psychedelic) {
            this.canvas.classList.add('jj-fx-psychedelic');
            this.canvas.style.filter = '';
            return;
        }
        this.canvas.classList.remove('jj-fx-psychedelic');

        const tokens = [];
        if (cssEff?.css) tokens.push(...cssEff.css);
        if (!this.canvasMode) tokens.push(...this._adjustmentTokens());

        this.canvas.style.filter = tokens.length ? tokens.join(' ') : 'none';
    }

    // --- canvas mode -----------------------------------------------------

    drawFrame(ctx, source, w, h) {
        if (!this.canvasMode || this.bypass) {
            ctx.drawImage(source, 0, 0, w, h);
            return;
        }

        const key = (this.effect && !this._bakeUnaffordable.has(this.effect)) ? this.effect : null;
        const timing = key && HEAVY_EFFECTS.has(key) && this._bakeProbe;
        const started = timing ? performance.now() : 0;

        this._paint(ctx, source, w, h, key);

        if (timing) this._recordBakeSample(performance.now() - started);
    }

    bakeInto(ctx, source, w, h, timeMs) {
        this._paint(ctx, source, w, h, this.effect, timeMs);
    }

    /** @private */
    _paint(ctx, source, w, h, effectKey, timeMs) {
        const eff = effectKey ? this.effects[effectKey] : null;
        const filter = this._canvasFilter(eff, timeMs);

        if (eff?.pixelate) {
            this._drawPixelated(ctx, source, w, h, this.pixelateSize, filter);
        } else {
            ctx.filter = filter;
            ctx.drawImage(source, 0, 0, w, h);
            ctx.filter = 'none';
        }

        if (eff?.overlay) this._drawOverlay(ctx, w, h, eff.overlay, timeMs);
    }

    /** @private */
    _canvasFilter(eff, timeMs) {
        const tokens = [];
        if (eff?.psychedelic) {
            const clock = timeMs ?? performance.now();
            const deg = Math.round(((clock % 4000) / 4000) * 360);
            tokens.push(`hue-rotate(${deg}deg)`, 'saturate(1.6)');
        } else if (eff?.css) {
            tokens.push(...eff.css);
        }
        tokens.push(...this._adjustmentTokens());
        return tokens.length ? tokens.join(' ') : 'none';
    }

    /** @private */
    _drawPixelated(ctx, source, w, h, level, filter) {
        const bw = Math.max(4, Math.round(w / level));
        const bh = Math.max(4, Math.round(h / level));
        if (!this._pixelBuffer) {
            this._pixelBuffer = document.createElement('canvas');
            this._pixelBufferCtx = this._pixelBuffer.getContext('2d');
        }
        const buf = this._pixelBuffer, bctx = this._pixelBufferCtx;
        if (buf.width !== bw || buf.height !== bh) { buf.width = bw; buf.height = bh; }

        bctx.filter = filter;
        bctx.drawImage(source, 0, 0, bw, bh);
        bctx.filter = 'none';

        const smoothing = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(buf, 0, 0, w, h);
        ctx.imageSmoothingEnabled = smoothing;
    }

    /** @private */
    _drawOverlay(ctx, w, h, kind, timeMs) {
        if (kind === 'scanlines') {
            const shown = this.canvas?.clientWidth || w;
            const cycle = Math.max(2, Math.round(SCANLINE_CYCLE * (w / shown)));
            const pattern = this._scanlinePattern(ctx, cycle);
            if (!pattern) return;
            const clock = timeMs ?? performance.now();
            const phase = (clock % 3000) / 3000;
            const stepped = Math.floor(phase * 60) / 60;
            ctx.save();
            ctx.globalAlpha = 0.9 + 0.1 * (1 - Math.abs(stepped * 2 - 1));
            ctx.fillStyle = pattern;
            ctx.fillRect(0, 0, w, h);
            ctx.restore();
            return;
        }
        if (kind === 'vignette') {
            ctx.save();
            ctx.translate(w / 2, h / 2);
            ctx.scale(w / 2, h / 2);
            const g = ctx.createRadialGradient(0, 0, 0.45, 0, 0, 1);
            g.addColorStop(0, 'rgba(0,0,0,0)');
            g.addColorStop(1, 'rgba(0,0,0,0.55)');
            ctx.fillStyle = g;
            ctx.fillRect(-1, -1, 2, 2);
            ctx.restore();
        }
    }

    /** @private */
    _scanlinePattern(ctx, cycle) {
        if (this._scanlines?.cycle !== cycle) {
            const tile = document.createElement('canvas');
            tile.width = 1;
            tile.height = cycle;
            const tctx = tile.getContext('2d');
            const g = tctx.createLinearGradient(0, 0, 0, cycle);
            g.addColorStop(0, 'rgba(0,0,0,0)');
            g.addColorStop(0.5, 'rgba(0,0,0,0)');
            g.addColorStop(0.75, 'rgba(0,0,0,0.28)');
            g.addColorStop(1, 'rgba(0,0,0,0.28)');
            tctx.fillStyle = g;
            tctx.fillRect(0, 0, 1, cycle);
            this._scanlines = { cycle, pattern: ctx.createPattern(tile, 'repeat') };
        }
        return this._scanlines.pattern;
    }

    // --- affordability probe ---------------------------------------------

    /** @private */
    _startBakeProbe() {
        this._bakeProbe = (this.canvasMode && this.effect && HEAVY_EFFECTS.has(this.effect)
            && !this._bakeUnaffordable.has(this.effect))
            ? { key: this.effect, skip: BAKE_PROBE_WARMUP, times: [] }
            : null;
    }

    /** @private */
    _recordBakeSample(ms) {
        const probe = this._bakeProbe;
        if (!probe || probe.key !== this.effect) return;
        if (probe.skip > 0) { probe.skip--; return; }

        probe.times.push(ms);
        if (probe.times.length < BAKE_PROBE_FRAMES) return;

        this._bakeProbe = null;
        const sorted = probe.times.slice().sort((a, b) => a - b);
        const median = sorted[sorted.length >> 1];
        if (median <= BAKE_BUDGET_MS) return;

        this._bakeUnaffordable.add(probe.key);
        this._apply();
        this.onBakeFallback?.(this.effects[probe.key]?.label || probe.key, median);
    }

    /** @private */
    _gradeToken() {
        if (!this.grade || !this.grades[this.grade] || this.gradeIntensity <= 0) return '';
        const pct = Math.round(this.gradeIntensity);
        const id = `jj-grade-${this.grade}-${pct}`;
        if (typeof document !== 'undefined' && document.getElementById && !document.getElementById(id)) {
            ensureGradeFilter(id, gradeMatrix(this.grade, pct), gradeCurve(this.grade, pct));
        }
        return `url(#${id})`;
    }

    /** @private */
    _temperatureToken() {
        const rounded = Math.round(this.temperature);
        if (!rounded) return '';
        const id = `jj-temp-${rounded < 0 ? 'c' : 'w'}${Math.abs(rounded)}`;
        if (typeof document !== 'undefined' && document.getElementById && !document.getElementById(id)) {
            ensureGradeFilter(id, temperatureMatrix(rounded), null);
        }
        return `url(#${id})`;
    }

    // --- fun-fx plumbing -------------------------------------------------
    _ensureSvgDefs() {
        if (typeof document === 'undefined' || document.getElementById('jj-fx-svg')) return;
        const holder = document.createElement('div');
        holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
        holder.innerHTML = SVG_DEFS;
        document.body.appendChild(holder);
    }

    _ensureFx() {
        const wrapper = this.player?.container?.querySelector('.jellyjump-video-wrapper');
        if (!wrapper) return;

        this._overlay = document.createElement('div');
        this._overlay.className = 'jellyjump-fx-overlay';
        wrapper.appendChild(this._overlay);

        this._pixelCanvas = document.createElement('canvas');
        this._pixelCanvas.className = 'jellyjump-fx-pixel';
        this._pixelCanvas.style.display = 'none';
        this._pixelCtx = this._pixelCanvas.getContext('2d');
        wrapper.appendChild(this._pixelCanvas);

        this._pixelateLevel = 0;
        this._frameCb = () => { if (this._pixelateLevel > 0) this._renderPixelate(); };
        if (this.player?.afterFrameRenderCallbacks) {
            this.player.afterFrameRenderCallbacks.push(this._frameCb);
        }
    }

    _setPixelate(level) {
        this._pixelateLevel = level;
        if (!this._pixelCanvas) return;
        if (level > 0) {
            this._pixelCanvas.style.display = 'block';
            this._renderPixelate();
        } else {
            this._pixelCanvas.style.display = 'none';
        }
    }

    _renderPixelate() {
        const src = this.canvas, fx = this._pixelCanvas, fctx = this._pixelCtx;
        if (!src || !fx || !fctx || !src.width || !src.height) return;
        const level = this._pixelateLevel || this.pixelateSize;
        const w = Math.max(4, Math.round(src.width / level));
        const h = Math.max(4, Math.round(src.height / level));
        if (fx.width !== w) fx.width = w;
        if (fx.height !== h) fx.height = h;
        fctx.imageSmoothingEnabled = false;
        fctx.clearRect(0, 0, w, h);
        try { fctx.drawImage(src, 0, 0, w, h); } catch { /* frame not ready */ }
    }

    destroy() {
        if (this._frameCb && this.player?.afterFrameRenderCallbacks) {
            const i = this.player.afterFrameRenderCallbacks.indexOf(this._frameCb);
            if (i !== -1) this.player.afterFrameRenderCallbacks.splice(i, 1);
        }
        this._overlay?.remove();
        this._pixelCanvas?.remove();
        this._pixelBuffer = null;
        this._pixelBufferCtx = null;
        this._scanlines = null;
    }
}

/**
 * Add one film-LUT filter (colour matrix + optional non-linear R/G/B tone
 * curves) to the shared SVG defs.
 * @param {string} id
 * @param {string} values - feColorMatrix values
 * @param {{r: string, g: string, b: string}|null} [curve]
 */
export function ensureGradeFilter(id, values, curve = null) {
    if (typeof document === 'undefined') return;
    const defs = document.querySelector?.('#jj-fx-svg defs');
    if (!defs || document.getElementById(id)) return;
    const NS = defs.namespaceURI;
    const filter = document.createElementNS(NS, 'filter');
    filter.setAttribute('id', id);
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    const matrix = document.createElementNS(NS, 'feColorMatrix');
    matrix.setAttribute('type', 'matrix');
    matrix.setAttribute('values', values);
    filter.appendChild(matrix);
    if (curve) {
        const transfer = document.createElementNS(NS, 'feComponentTransfer');
        for (const [tag, table] of [['feFuncR', curve.r], ['feFuncG', curve.g], ['feFuncB', curve.b]]) {
            const fn = document.createElementNS(NS, tag);
            fn.setAttribute('type', 'table');
            fn.setAttribute('tableValues', table);
            transfer.appendChild(fn);
        }
        filter.appendChild(transfer);
    }
    defs.appendChild(filter);
}
