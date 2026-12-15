#version 300 es
/*
 * ═══════════════════════════════════════════════════════════════════════════
 * 《等温线》ISOTHERM — “会呼吸的等温光图” / fragment stage
 * ═══════════════════════════════════════════════════════════════════════════
 * 单次全屏 pass 的分层结构（由底向上）：
 *   1. 屏幕空间温度标量场 T：以一条缓慢呼吸的基准等温轴为骨架，叠加域扭曲
 *      流动噪声、心绪偏置、指针局部扰动与聚光扰动；T 的零水平集就是 0℃ 线。
 *   2. 遮罩：DataV 精简轮廓由 2D Canvas 光栅化为 uMask（归一化屏幕坐标，
 *      左上原点）。陆地区域用完整寒暖发光色，域外只留低亮度余温与微弱等高线。
 *   3. 极夜墨—深青—冰芯青的寒区色带与墨—朱砂—余烬—日光的暖区色带；
 *      色彩在近似线性光空间叠加，最后统一曝光映射回 sRGB。
 *   4. 温度场等高线（域扭曲使线条缓慢游走、呼吸）；零线单独抑制，让位于主光带。
 *   5. 横贯画面的 0℃ 发光等温带：冷侧冰青、暖侧金橙，高斯核心 + 中层光晕 +
 *      宽幅大气辉光；沿带流动的噪声光屑/局部高光由屏幕横向速度驱动。
 *   6. 指针追光：鼠标附近局部温差产生折射般的等高线弯折，并叠加柔光。
 *   7. 悬停/聚焦/随机选城的聚光：目标处升温成局部热核，随机时叠加扩散光环。
 *   8. 轮廓边缘冷/暖描边、胶片颗粒、暗角。
 *
 * 所有颜色都来自 tokens.css 的令牌（经 uniform 传入）；本文件不定义新色相。
 * 性能：不使用纹理循环/帧缓冲，仅一次 draw call；DPR 在 JS 侧封顶。
 * ═══════════════════════════════════════════════════════════════════════════
 */
precision highp float;
precision highp sampler2D;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;        // 实际帧缓冲像素（CSS 像素 × DPR）
uniform float uTime;             // 已按心绪 tempo 积分的热力时间（秒）
uniform sampler2D uMask;         // 陆地覆盖遮罩：左上原点，R=coverage
uniform vec2 uPointer;           // 指针位置，舞台归一化，左上原点
uniform float uPointerStrength;  // 0..1，离开时在 JS 侧平滑衰减
uniform vec3 uFocus;             // xy 目标位置（舞台归一化，左上原点），z 聚光强度
uniform float uSearch;           // 0..1，随机选城时的寻温扫描能量
uniform float uBias;             // 温度偏置（心绪）
uniform float uContrast;         // 温度对比（心绪）
uniform float uEnergy;           // 发光增益（心绪）
uniform vec3 uCoolTint;          // 冷侧发光色（sRGB 0..1，由令牌混合）
uniform vec3 uWarmTint;          // 暖侧发光色（sRGB 0..1，由令牌混合）

/* 设计令牌（sRGB 0..1），由 atlasAtmosphere.ts 的 TOKEN_RGB 传入。 */
uniform vec3 uInk;
uniform vec3 uInkRaised;
uniform vec3 uInkSoft;
uniform vec3 uInkDeep;
uniform vec3 uFrost;
uniform vec3 uPaper;
uniform vec3 uEmber;
uniform vec3 uGold;
uniform vec3 uCinnabar;

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

/* ── 噪声工具 ─────────────────────────────────────────────────────────────── */

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

/* 平滑值噪声；足够柔和，适合被域扭曲后当作流体/等离子体底层。 */
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

/* 四层分形布朗运动；每层旋转坐标避免轴向纹理伪影。 */
float fbm(vec2 p) {
  float sum = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 4; i++) {
    sum += amp * vnoise(p);
    p = ROT * p * 2.03 + vec2(17.3, 9.2);
    amp *= 0.5;
  }
  return sum;
}

/* 三层版本用于高频光屑/细波纹，节省移动端填充率。 */
float fbm3(vec2 p) {
  float sum = 0.0;
  float amp = 0.55;
  for (int i = 0; i < 3; i++) {
    sum += amp * vnoise(p);
    p = ROT * p * 2.07 + vec2(7.1, 13.7);
    amp *= 0.5;
  }
  return sum;
}

vec3 lin(vec3 srgb) {
  return pow(max(srgb, vec3(0.00001)), vec3(2.2));
}

/* ── 遮罩环形采样：薄半径画描边，宽半径画向域外晕染的光。 ──────────────────── */
float ringBlur(vec2 uv, vec2 radius) {
  float sum = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.78539816;
    sum += texture(uMask, uv + vec2(cos(a), sin(a)) * radius).r;
  }
  return sum * 0.125;
}

/* ── 0℃ 基准轴：横贯全宽的三重正弦缓弧，随时间极慢地换气。 ───────────────── */
float isothermAxis(float x, float t) {
  float breath = 0.22 * sin(t * 0.31);
  float longWave = 0.050 * sin(x * 5.1 + 0.55 + breath);
  float shortWave = 0.017 * sin(x * 12.3 + 1.15 + t * 0.07);
  float slope = -0.050 * (x - 0.5);
  return 0.489 + slope + longWave + shortWave;
}

void main() {
  /* vUv 为左下原点（OGL 三角面片），翻成与 DOM/遮罩一致的左上原点。 */
  vec2 p = vec2(vUv.x, 1.0 - vUv.y);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 q = vec2(p.x * aspect, p.y); // 以高度为单位、比例正确的坐标
  float t = uTime;

  /* 令牌转线性光，混合发光时比 sRGB 直接相加更接近真实光色。 */
  vec3 inkL = lin(uInk);
  vec3 raisedL = lin(uInkRaised);
  vec3 softL = lin(uInkSoft);
  vec3 deepL = lin(uInkDeep);
  vec3 frostL = lin(uFrost);
  vec3 paperL = lin(uPaper);
  vec3 emberL = lin(uEmber);
  vec3 goldL = lin(uGold);
  vec3 cinnabarL = lin(uCinnabar);
  vec3 cool = lin(uCoolTint);
  vec3 warm = lin(uWarmTint);

  /* ═ 1. 遮罩与域扭曲流动噪声 ═══════════════════════════════════════════ */
  vec2 texel = 1.0 / vec2(textureSize(uMask, 0));
  float land = texture(uMask, p).r;
  float edgeBlur = ringBlur(p, texel * vec2(1.35, 1.35));
  float outerBlur = ringBlur(p, texel * vec2(5.5, 5.5));

  vec2 drift = vec2(t * 0.026, -t * 0.015);
  vec2 warp = vec2(
    fbm3(q * 1.32 + drift),
    fbm3(q * 1.32 + vec2(5.7, 1.9) - drift * 1.18)
  );
  /* 两层噪声：大尺度翻涌负责色面与等高线呼吸，小尺度涟漪负责边缘闪动。 */
  vec2 warped = q + (warp - 0.5) * vec2(0.54, 0.64);
  float billow = fbm(warped * 2.55 + vec2(t * 0.034, -t * 0.019));
  float ripple = fbm3(warped * 5.3 + vec2(-t * 0.052, t * 0.026) + vec2(3.1, 7.7));

  /* ═ 2. 温度标量场 T 与扰动 ═════════════════════════════════════════════ */
  float axis = isothermAxis(p.x, t);
  float fieldNoise = (billow - 0.50) * 0.52 + (ripple - 0.50) * 0.21 + (warp.x - 0.50) * 0.12;
  float temp = (p.y - axis) * 2.08 + fieldNoise + uBias;

  vec2 pa = vec2(p.x * aspect, p.y);

  /* 指针：局部温差如透镜，沿距离衰减地扭曲等温线并轻轻加热附近。 */
  vec2 pointerA = vec2(uPointer.x * aspect, uPointer.y);
  vec2 dPtr = pa - pointerA;
  float ptrDist = length(dPtr);
  float ptrHalo = exp(-ptrDist * ptrDist * 24.0) * uPointerStrength;
  float ptrCore = exp(-ptrDist * ptrDist * 96.0) * uPointerStrength;
  temp += ptrHalo * (0.185 * sin(dPtr.y * 31.0 - t * 0.85 + dPtr.x * 9.0) + 0.11 * cos(dPtr.x * 27.0 + t * 0.62)) + ptrCore * 0.085;

  /* 聚光目标：悬停/聚焦/随机选中的真实坐标。局部升温让零线向目标处聚拢。 */
  vec2 focusA = vec2(uFocus.x * aspect, uFocus.y);
  vec2 dFocus = pa - focusA;
  float focusDist = length(dFocus);
  float focusCore = exp(-focusDist * focusDist * 46.0) * uFocus.z;
  temp += focusCore * 0.16;

  temp *= uContrast;
  float absT = abs(temp);
  float warmSide = smoothstep(-0.014, 0.014, temp);
  float coldAmt = smoothstep(0.0, 1.02, max(-temp, 0.0));
  float warmAmt = smoothstep(0.0, 1.02, max(temp, 0.0));

  /*
   * 等离子体光势：翻涌、涟漪与第二层扭曲合成 energyRaw。
   * energy 把观测到的窄幅波动拉开为 0..1 连续光势；hotSpark 再把能量集中
   * 到峰顶，使大部分陆地保持深色墨底，只有热核、丝带与脊线真正点亮。
   */
  float energyRaw = billow * 0.48 + ripple * 0.52 + (warp.y - 0.5) * 0.22;
  float energy = clamp((energyRaw - 0.38) * 3.4, 0.0, 1.0);
  float hotSpark = pow(energy, 1.5);
  /* filaments 提取细涟漪的亮峰；ridge 取涟漪场的等值山脊作为细丝高光。 */
  float filaments = smoothstep(0.46, 0.76, ripple + billow * 0.30 - 0.10);
  float ridge = pow(clamp(1.0 - abs(ripple * 2.0 - 1.0), 0.0, 1.0), 3.4);
  /* 极光帘幕：把域扭曲坐标拉伸后取脊线，得到顺流游走的细丝与熔金丝缕。 */
  vec2 veilUv = vec2(warped.x * 5.0 + warped.y * 2.2, warped.y * 2.3 - warped.x * 1.2) + drift * 1.2 + vec2(0.0, t * 0.03);
  float veil = fbm3(veilUv);
  /* 取 veil 等值线附近极窄的带状邻域：多条平行的极光丝带，而非团块。 */
  float threadCore = 1.0 - smoothstep(0.0, 0.024, abs(veil - 0.50));
  float threadOuter = 1.0 - smoothstep(0.0, 0.030, abs(veil - 0.585));
  float threadEdge = 1.0 - smoothstep(0.0, 0.020, abs(veil - 0.405));
  float threads = max(threadCore, max(threadOuter * 0.78, threadEdge * 0.66));
  threads *= 0.72 + 0.28 * filaments;

  /* ═ 3. 寒暖色面：极夜墨暗底 + 受光势驱动的多层自发光 ═══════════════════ */
  /*
   * 寒区：极夜墨青 / 深青作底，冰芯青随 hotSpark 升起，冰晶丝带与脊线
   * 叠上更浅的冷光；只有最热的核心才接近纸白。
   */
  vec3 coldCol = mix(deepL, softL * 0.74 + cool * 0.03, 0.24 + 0.58 * coldAmt);
  /* 深青底上的环境微光，让暗部仍可辨认出青色而非黑块。 */
  coldCol += cool * coldAmt * (0.05 + 0.07 * coldAmt);
  /* 主发光：随热势从深青逐步升至冰青；只有热核才接近纸白。 */
  coldCol += cool * coldAmt * hotSpark * (0.52 + 0.72 * coldAmt);
  coldCol += mix(cool, frostL, 0.45) * pow(hotSpark, 1.7) * (0.25 + 0.42 * coldAmt);
  coldCol += mix(cool, paperL, 0.30) * threads * coldAmt * (0.11 + 0.62 * hotSpark);
  coldCol += mix(cool, paperL, 0.22) * ridge * coldAmt * hotSpark * 0.36;

  /*
   * 暖区：墨、深青与朱砂调成酒红暗烬作底，余烬橙主发光叠在其上；
   * 峰顶再叠日光金与极少量纸白，形成从暗红→橙→金的熔金层次。
   */
  vec3 warmCol = mix(deepL, softL * 0.34 + cinnabarL * 0.04 + inkL * 0.10, 0.26 + 0.58 * warmAmt);
  /* 朱砂色的暗部余温：让暖区暗面是酒红/暗烬，而不是灰褐。 */
  warmCol += cinnabarL * warmAmt * (0.06 + 0.08 * warmAmt);
  /* 余烬橙主发光，随后以日光金点亮峰顶。 */
  warmCol += warm * warmAmt * hotSpark * (0.36 + 0.98 * warmAmt);
  warmCol += emberL * warmAmt * hotSpark * 0.22;
  warmCol += goldL * pow(hotSpark, 1.55) * (0.10 + 0.52 * warmAmt);
  warmCol += mix(goldL, paperL, 0.24) * threads * warmAmt * (0.10 + 0.62 * hotSpark);
  warmCol += warm * ridge * warmAmt * hotSpark * 0.48;

  vec3 landCol = mix(coldCol, warmCol, warmSide);

  /* 域外：回归极夜墨的安静，只留更低阈值驱动的余温流动与极淡丝带。 */
  float outsideAmt = max(coldAmt, warmAmt);
  vec3 tint = mix(cool, warm, warmSide);
  vec3 outsideCol = mix(deepL, deepL + inkL * 0.26 + raisedL * 0.12, clamp(outsideAmt * 0.9, 0.0, 1.0));
  float outsideGlow = clamp((energyRaw - 0.42) * 1.25, 0.0, 1.0);
  outsideCol += tint * (0.0025 + 0.024 * outsideGlow * outsideGlow + 0.012 * filaments) * (0.30 + 0.70 * outsideGlow) * (0.40 + 0.60 * outsideAmt);
  outsideCol += tint * threads * (0.006 + 0.020 * outsideGlow) * (0.35 + 0.65 * outsideAmt);
  outsideCol += inkL * 0.10;

  float inside = smoothstep(0.0, 0.94, land);
  vec3 col = mix(outsideCol, landCol, inside);

  /* ═ 4. 流动的地形等高线（由温度势能面生成） ═══════════════════════════ */
  float contourCoord = temp * 6.15 + (billow - 0.5) * 1.15 + (ripple - 0.5) * 0.28 + 0.085 * sin(t * 0.23 + p.x * 2.7);
  float contourDist = abs(fract(contourCoord + 0.5) - 0.5);
  float contourAA = fwidth(contourCoord);
  float contourLine = 1.0 - smoothstep(0.0, min(contourAA * 1.30, 0.34), contourDist);

  /* 每四层加粗一条计曲线，让地形读数更有层次。 */
  float majorCoord = contourCoord * 0.25;
  float majorDist = abs(fract(majorCoord + 0.5) - 0.5);
  float majorAA = fwidth(majorCoord);
  float majorLine = 1.0 - smoothstep(0.0, min(majorAA * 1.12, 0.30), majorDist);
  float contourMask = max(contourLine * 0.58, majorLine * 0.92);

  /* 0℃ 主光带附近抑制普通等高线，避免双线/摩尔纹抢主角。 */
  float zeroGuard = smoothstep(0.020, 0.085, absT);
  vec3 contourTint = mix(cool, mix(warm, goldL, 0.58), warmSide);
  contourTint = mix(contourTint, paperL, 0.16 + 0.14 * energy);
  float contourEmission = contourMask * zeroGuard * uEnergy * (inside * (0.44 + 0.50 * energy) + (1.0 - inside) * 0.038);
  col += contourTint * contourEmission;

  /* 地块内的“热力地形”次级等值线：只取翻涌场本身，绕开主温度轴的等距感。 */
  float reliefCoord = (fbm3(warped * 1.42 + drift * 0.8) - 0.46) * 9.0 + temp * 1.35;
  float reliefDist = abs(fract(reliefCoord + 0.5) - 0.5);
  float reliefLine = 1.0 - smoothstep(0.0, min(fwidth(reliefCoord) * 1.15, 0.30), reliefDist);
  col += mix(tint, paperL, 0.08) * reliefLine * inside * zeroGuard * (0.04 + 0.085 * energy) * uEnergy;

  /* ═ 5. 0℃ 发光等温带 + 流动光屑 ═══════════════════════════════════════ */
  float breath = 0.88 + 0.12 * sin(t * 0.64 + p.x * 4.6);
  float core = exp(-pow(absT / (0.0105 * breath), 2.0));
  float inner = exp(-pow(absT / (0.033 * breath), 2.0));
  float halo = exp(-absT / (0.108 * breath));
  float wideHalo = exp(-absT / (0.285 * breath));

  vec3 bandWarm = mix(warm, goldL, 0.46);
  vec3 bandCool = mix(cool, frostL, 0.36);
  vec3 bandTint = mix(bandCool, bandWarm, warmSide);
  vec3 bandCoreTint = mix(bandTint, paperL, 0.62);

  /* 陆地上更实，离开陆地后略收，但整条线始终横贯画面。 */
  float bandPresence = 0.77 + 0.23 * inside;
  float bandPower = core * 0.60 + inner * 0.34 + halo * 0.14 + wideHalo * 0.038;
  col += bandTint * bandPower * bandPresence * (0.86 + 0.14 * uEnergy);
  col += bandCoreTint * core * (0.11 + 0.08 * energy) * bandPresence;

  /* 沿等温带向右游动的光屑：两层异速噪声，亮斑越亮处核心越集中。 */
  float flowFieldA = fbm3(vec2(p.x * 10.5 - t * 0.29, temp * 18.0 + t * 0.06));
  float flowFieldB = fbm3(vec2(p.x * 26.0 - t * 0.505 + 4.7, temp * 55.0 - t * 0.09));
  float packets = smoothstep(0.49, 0.775, flowFieldA) * exp(-pow(absT / (0.036 * breath), 2.0));
  float flecks = smoothstep(0.565, 0.785, flowFieldB) * exp(-pow(absT / (0.0155 * breath), 2.0));
  vec3 fleckTint = mix(frostL, mix(goldL, paperL, 0.32), warmSide);
  col += mix(bandTint, paperL, 0.42) * packets * (0.55 + 0.75 * packets) * bandPresence * 0.86;
  col += fleckTint * flecks * (1.02 + 0.34 * uSearch) * bandPresence;

  /*
   * 流动光屑（真正的粒子层）：以 T≈0 为轨道，沿屏幕横向用整数格点生成
   * 两类向右漂流的拉长高光。rel = 相对粒子中心的横向距离（以画面高度为
   * 单位）；纵向直接用温度标量 T，因此粒子永远贴着会呼吸的等温线。
   * 每个格点随机决定是否出现、位置、长度、粗细和亮度；边缘窗让粒子
   * 在换格时淡出，不会跳变。
   */
  float gx = p.x * aspect;
  float g1u = gx * 22.0 - t * 0.55;
  float g1c = floor(g1u);
  float g1f = fract(g1u);
  float g1seed = hash12(vec2(g1c, 7.31));
  float g1present = smoothstep(0.36, 0.78, g1seed);
  float g1pos = 0.24 + 0.52 * hash12(vec2(g1c, 3.73));
  float g1rel = (g1f - g1pos) / 22.0;
  float g1len = mix(0.012, 0.027, hash12(vec2(g1c, 9.17)));
  float g1thick = mix(0.0032, 0.0064, hash12(vec2(g1c, 4.29)));
  float g1window = smoothstep(0.0, 0.16, g1f) * smoothstep(1.0, 0.84, g1f);
  float glintLong = exp(-pow(g1rel / g1len, 2.0)) * exp(-pow(temp / (2.08 * g1thick), 2.0)) * g1window * g1present;

  float g2u = gx * 35.0 - t * 0.92 + 5.3;
  float g2c = floor(g2u);
  float g2f = fract(g2u);
  float g2seed = hash12(vec2(g2c, 13.57));
  float g2present = smoothstep(0.44, 0.84, g2seed);
  float g2pos = 0.25 + 0.5 * hash12(vec2(g2c, 6.41));
  float g2rel = (g2f - g2pos) / 35.0;
  float g2len = mix(0.0042, 0.0095, hash12(vec2(g2c, 8.83)));
  float g2thick = mix(0.0020, 0.0042, hash12(vec2(g2c, 2.67)));
  float g2amp = mix(0.36, 1.0, hash12(vec2(g2c, 15.91)));
  float g2window = smoothstep(0.0, 0.16, g2f) * smoothstep(1.0, 0.84, g2f);
  /* 短光屑成对悬浮在光带上下的光晕里：冷侧上方冰晶、暖侧下方金屑，更容易被看见。 */
  float g2above = exp(-pow((temp + 0.030) / (2.08 * g2thick), 2.0));
  float g2below = exp(-pow((temp - 0.034) / (2.08 * g2thick), 2.0));
  float glintShort = exp(-pow(g2rel / g2len, 2.0)) * (g2above + g2below * 0.92) * g2window * g2present * g2amp;

  vec3 glintTint = mix(frostL, goldL, warmSide);
  col += mix(glintTint, paperL, 0.36) * glintLong * bandPresence * 1.95;
  col += mix(glintTint, paperL, 0.52) * glintShort * (0.82 + 0.18 * inside) * 1.88;

  /* ═ 6. 轮廓描边与域外光晕 ═══════════════════════════════════════════════ */
  float contourEdge = clamp(abs(land - edgeBlur) * 3.1, 0.0, 1.0);
  float outerGlow = smoothstep(0.015, 0.62, outerBlur) * (1.0 - land);
  vec3 rimTint = mix(cool, mix(warm, goldL, 0.42), warmSide);
  col += rimTint * (contourEdge * 0.30 + outerGlow * 0.10) * (0.7 + 0.3 * uEnergy);
  col += mix(rimTint, paperL, 0.40) * contourEdge * contourEdge * 0.10;

  /* ═ 7. 指针追光与聚光目标 ═══════════════════════════════════════════════ */
  float ptrGlow = ptrHalo * (0.12 + 0.20 * energy);
  col += mix(cool, warm, warmSide * 0.72 + 0.12) * ptrGlow * 0.62;
  col += paperL * ptrCore * 0.085;

  vec3 focusTint = mix(cool, warm, clamp(warmSide * 0.8 + 0.14, 0.0, 1.0));
  float focusStrength = uFocus.z;
  col += focusTint * focusCore * (0.20 + 0.26 * energy);
  col += mix(focusTint, paperL, 0.4) * exp(-focusDist * focusDist * 16.0) * focusStrength * 0.075;

  /* 随机寻温：从目标向外扩散的细环，像罗盘锁定了热源；常规悬停不触发。 */
  if (uSearch > 0.001) {
    float wave = focusDist * 34.0 - t * 7.4;
    float rings = pow(0.5 + 0.5 * sin(wave), 9.0) * exp(-focusDist * 6.4);
    float lockRing = exp(-pow((focusDist - 0.042) / 0.0075, 2.0));
    col += mix(focusTint, paperL, 0.55) * (rings * 0.52 + lockRing * 0.32) * uSearch;
    col += warm * focusCore * 0.18 * uSearch;
  }

  /* ═ 8. 曝光、暗角与细颗粒 ═══════════════════════════════════════════════ */
  col *= 1.08 + 0.06 * uEnergy;
  vec3 mapped = vec3(1.0) - exp(-col * 1.32);
  mapped = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));
  /* 显示空间色彩等级：轻微提高饱和度，让余烬橙保持橙红、冰青不落入灰蓝。 */
  float luma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = clamp(mix(vec3(luma), mapped, 1.42), 0.0, 1.0);

  /* 暗角：把注意力压向发光陆地与标题，同时让四周沉入极夜墨。 */
  vec2 vc = (p - 0.5) * vec2(1.08, 1.0);
  float vig = 1.0 - 0.34 * smoothstep(0.38, 0.86, length(vc) * 1.12);
  mapped *= vig;

  /* 细胶片颗粒：时间量化到 24fps，避免每帧全量白噪闪烁；静态帧也保有纸感。 */
  float grain = hash12(gl_FragCoord.xy + floor(t * 24.0) * vec2(11.3, 7.7)) - 0.5;
  mapped += grain * 0.031;
  mapped += (hash12(gl_FragCoord.yx + 3.17) - 0.5) * 0.008;

  fragColor = vec4(clamp(mapped, 0.0, 1.0), 1.0);
}
