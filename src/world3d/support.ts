// Checagem leve (sem carregar o Three.js) de suporte a 3D.

/** Testa se o navegador tem WebGL com aceleração de vídeo (senão, o jogo fica em 2D). */
export function supportsWebGL3D(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const forced = params.get('modo') ?? params.get('cidade');
    if (forced === '2d') return false;
    if (forced === '3d') return true;
    const probe = document.createElement('canvas');
    const gl = (probe.getContext('webgl2', { failIfMajorPerformanceCaveat: true }) ?? probe.getContext('webgl', { failIfMajorPerformanceCaveat: true })) as WebGLRenderingContext | null;
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
