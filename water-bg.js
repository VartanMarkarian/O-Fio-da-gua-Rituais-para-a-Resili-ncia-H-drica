(function () {

const reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

const canvasEl = document.getElementById("bg-canvas");
if (!canvasEl) return;

const gl = canvasEl.getContext("webgl") || canvasEl.getContext("experimental-webgl");
if (!gl) return;

const devicePixelRatio = Math.min(window.devicePixelRatio || 1, 2);

const vsSource = `
precision mediump float;
varying vec2 vUv;
attribute vec2 a_position;
void main() {
vUv = .5 * (a_position + 1.);
gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const fsSource = `
precision mediump float;
varying vec2 vUv;
uniform sampler2D u_image_texture;
uniform float u_time;
uniform float u_ratio;
uniform float u_img_ratio;
uniform float u_blueish;
uniform float u_scale;
uniform float u_illumination;
uniform float u_surface_distortion;
uniform float u_water_distortion;

vec3 mod289(vec3 x) { return x - floor(x * (1. / 289.)) * 289.; }
vec2 mod289(vec2 x) { return x - floor(x * (1. / 289.)) * 289.; }
vec3 permute(vec3 x) { return mod289(((x * 34.) + 1.) * x); }

float snoise(vec2 v) {
const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
vec2 i = floor(v + dot(v, C.yy));
vec2 x0 = v - i + dot(i, C.xx);
vec2 i1;
i1 = (x0.x > x0.y) ? vec2(1., 0.) : vec2(0., 1.);
vec4 x12 = x0.xyxy + C.xxzz;
x12.xy -= i1;
i = mod289(i);
vec3 p = permute(permute(i.y + vec3(0., i1.y, 1.)) + i.x + vec3(0., i1.x, 1.));
vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.);
m = m * m;
m = m * m;
vec3 x = 2. * fract(p * C.www) - 1.;
vec3 h = abs(x) - 0.5;
vec3 ox = floor(x + 0.5);
vec3 a0 = x - ox;
m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
vec3 g;
g.x = a0.x * x0.x + h.x * x0.y;
g.yz = a0.yz * x12.xz + h.yz * x12.yw;
return 130. * dot(m, g);
}

mat2 rotate2D(float r) {
return mat2(cos(r), sin(r), -sin(r), cos(r));
}

float surface_noise(vec2 uv, float t, float scale) {
vec2 n = vec2(.1);
vec2 N = vec2(.1);
mat2 m = rotate2D(.5);
for (int j = 0; j < 10; j++) {
uv *= m;
n *= m;
vec2 q = uv * scale + float(j) + n + (.5 + .5 * float(j)) * (mod(float(j), 2.) - 1.) * t;
n += sin(q);
N += cos(q) / scale;
scale *= 1.2;
}
return (N.x + N.y + .1);
}

void main() {
vec2 uv = vUv;
uv.y = 1. - uv.y;
uv.x *= u_ratio;

float t = .0007 * u_time;
vec3 color = vec3(0.);

float outer_noise = snoise((.3 + .08 * sin(t)) * uv + vec2(0., .15 * t));
vec2 surface_noise_uv = 2. * uv + (outer_noise * .2);

float surf_noise = surface_noise(surface_noise_uv, t, u_scale);
surf_noise *= pow(uv.y, .3);
surf_noise = pow(surf_noise, 2.);

vec2 img_uv = vUv;
img_uv -= .5;
// "cover" fit: always fill the whole screen, cropping the image instead of leaving empty borders
if (u_ratio > u_img_ratio) {
img_uv.y = img_uv.y * u_img_ratio / u_ratio;
} else {
img_uv.x = img_uv.x * u_ratio / u_img_ratio;
}
// slight zoom-in leaves room for the distortion so the edges never show empty space
img_uv *= .9;
img_uv += .5;
img_uv.y = 1. - img_uv.y;

img_uv += (u_water_distortion * outer_noise);
img_uv += (u_surface_distortion * surf_noise);

vec4 img = texture2D(u_image_texture, clamp(img_uv, 0., 1.));
img *= (1. + u_illumination * surf_noise);

color += img.rgb;
color += u_illumination * vec3(1. - u_blueish, 1., 1.) * surf_noise;

gl_FragColor = vec4(color, 1.);
}
`;

function createShader(source, type) {
const shader = gl.createShader(type);
gl.shaderSource(shader, source);
gl.compileShader(shader);
if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
console.error(gl.getShaderInfoLog(shader));
gl.deleteShader(shader);
return null;
}
return shader;
}

const vertexShader = createShader(vsSource, gl.VERTEX_SHADER);
const fragmentShader = createShader(fsSource, gl.FRAGMENT_SHADER);
if (!vertexShader || !fragmentShader) return;

const program = gl.createProgram();
gl.attachShader(program, vertexShader);
gl.attachShader(program, fragmentShader);
gl.linkProgram(program);
if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
console.error(gl.getProgramInfoLog(program));
return;
}

const uniforms = {};
const uniformCount = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
for (let i = 0; i < uniformCount; i++) {
const name = gl.getActiveUniform(program, i).name;
uniforms[name] = gl.getUniformLocation(program, name);
}

const vertices = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
const vertexBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

gl.useProgram(program);

const positionLocation = gl.getAttribLocation(program, "a_position");
gl.enableVertexAttribArray(positionLocation);
gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

// Gentle, subtle settings — calmer and slower than the original demo defaults.
const params = {
blueish: .45,
scale: 4,
illumination: .10,
surfaceDistortion: .035,
waterDistortion: .015
};

gl.uniform1f(uniforms.u_blueish, params.blueish);
gl.uniform1f(uniforms.u_scale, params.scale);
gl.uniform1f(uniforms.u_illumination, params.illumination);
gl.uniform1f(uniforms.u_surface_distortion, params.surfaceDistortion);
gl.uniform1f(uniforms.u_water_distortion, params.waterDistortion);

let image = null;
let ready = false;

function resizeCanvas() {
canvasEl.width = window.innerWidth * devicePixelRatio;
canvasEl.height = window.innerHeight * devicePixelRatio;
gl.viewport(0, 0, canvasEl.width, canvasEl.height);
gl.uniform1f(uniforms.u_ratio, canvasEl.width / canvasEl.height);
if (image) {
gl.uniform1f(uniforms.u_img_ratio, image.naturalWidth / image.naturalHeight);
}
}

function drawFrame(time) {
gl.uniform1f(uniforms.u_time, time);
gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function render() {
if (!ready) return;
drawFrame(performance.now());
requestAnimationFrame(render);
}

// Embedded data URI (bg-texture.js) works even when the page is opened straight from a folder (file://),
// where browsers block WebGL from reading regular image files.
image = new Image();
image.src = window.WATER_BG_TEXTURE || "background.jpg";

image.onload = () => {
const texture = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texture);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
try {
gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
} catch (e) {
canvasEl.style.display = "none";
return;
}
gl.uniform1i(uniforms.u_image_texture, 0);
resizeCanvas();
ready = true;
if (reduceMotion) {
drawFrame(0);
} else {
render();
}
};

image.onerror = () => {
canvasEl.style.display = "none";
};

window.addEventListener("resize", () => {
resizeCanvas();
if (ready && reduceMotion) drawFrame(0);
});

})();
