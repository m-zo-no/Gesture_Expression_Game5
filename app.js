const $ = (id) => document.getElementById(id);

const video = $("video");


// ========================================
// お題
// ========================================

const TOPICS = [
  "うれしい",
  "おこった",
  "かなしい",
  "くやしい",
  "さみしい",
  "わくわく",
  "えっへん",
  "いやだ",
  "こまった",
  "ほっとする"
];


// ========================================
// 添付画像に合わせたヒント
// ========================================

const TIPS = [
  "両手を 高く上げよう",
  "胸の前で 腕を組もう",
  "片手を 目もとに",
  "両手を グーにして 力を入れよう",
  "自分を ぎゅっと抱きしめよう",
  "胸の前で 両手をグーに",
  "腰に手を おいて 胸をはろう",
  "両手を パーにして 前に出そう",
  "片手を 頭のよこに",
  "両手を 胸にあてよう"
];


// ========================================
// ゲーム設定
// ========================================

// １問の表示時間
const QUESTION_SECONDS = 10;

// 残り何秒から音を鳴らすか
const COUNTDOWN_SOUND_SECONDS = 3;

// 正解マークの表示時間
const CORRECT_DISPLAY_MS = 2000;

// 正解後、次のお題までのカウントダウン
const NEXT_QUESTION_SECONDS = 3;

// 添付画像
const IMAGE_PATH = "./emotions.jpeg";


// ========================================
// 添付画像の切り出し位置
//
// 元画像：768 × 1024
//
// 左上から
// うれしい・おこった
// かなしい・くやしい
// さみしい・わくわく
// えっへん・いやだ
// こまった・ほっとする
// ========================================

const IMAGE_RECTS = [

  // うれしい
  { x: 88, y: 132, w: 276, h: 131 },

  // おこった
  { x: 405, y: 132, w: 276, h: 131 },

  // かなしい
  { x: 88, y: 316, w: 276, h: 131 },

  // くやしい
  { x: 405, y: 316, w: 276, h: 131 },

  // さみしい
  { x: 88, y: 500, w: 276, h: 131 },

  // わくわく
  { x: 405, y: 500, w: 276, h: 131 },

  // えっへん
  { x: 88, y: 684, w: 276, h: 131 },

  // いやだ
  { x: 405, y: 684, w: 276, h: 131 },

  // こまった
  { x: 88, y: 868, w: 276, h: 131 },

  // ほっとする
  { x: 405, y: 868, w: 276, h: 131 }

];


// ========================================
// MediaPipe設定
// ========================================

const VERSION = "0.10.21";

const CDN =
  `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;

const MODELS =
  "https://storage.googleapis.com/mediapipe-models";

const reducedMotion =
  matchMedia("(prefers-reduced-motion: reduce)");


// ========================================
// 変数
// ========================================

let poseModel;
let handModel;
let visionFiles;

let handLoading = false;

let stream;
let audio;

let run = 0;

let raf = 0;
let confettiRaf = 0;

let score = 0;

let gameActive = false;

let activeNotes = new Set();

let sourceImage = null;

let imagePromise = null;

const wait = (ms) =>
  new Promise((resolve) => setTimeout(resolve, ms));


// ========================================
// 正解後のカウントダウン表示
// 左半分のイラスト表示位置に追加
// ========================================

const nextCountdown =
  document.createElement("p");

nextCountdown.id = "next-countdown";

nextCountdown.className = "timer";

nextCountdown.setAttribute(
  "role",
  "timer"
);

nextCountdown.hidden = true;

$("topic-image").parentElement.appendChild(
  nextCountdown
);


// ========================================
// 画面切り替え
// ========================================

function show(screen) {

  for (const id of ["home", "game"]) {

    $(id).hidden = id !== screen;

  }

}


// ========================================
// ランダム並び替え
// ========================================

function shuffled(items) {

  const copy = [...items];

  for (let i = copy.length - 1; i > 0; i--) {

    const j = Math.floor(Math.random() * (i + 1));

    [copy[i], copy[j]] = [copy[j], copy[i]];

  }

  return copy;

}


// ========================================
// 添付画像の読み込み
// ========================================

function loadIllustration() {

  if (sourceImage) {
    return Promise.resolve(sourceImage);
  }

  if (imagePromise) {
    return imagePromise;
  }

  imagePromise = new Promise((resolve, reject) => {

    const image = new Image();

    image.onload = () => {

      sourceImage = image;

      resolve(image);

    };

    image.onerror = () => {

      imagePromise = null;

      reject(new Error("IMAGE_LOAD_ERROR"));

    };

    image.src = IMAGE_PATH;

  });

  return imagePromise;

}


// ========================================
// お題に対応するイラストの表示
// ========================================

function drawIllustration(topic) {

  const index = TOPICS.indexOf(topic);

  if (index < 0 || !sourceImage) {
    return;
  }

  const rect = IMAGE_RECTS[index];

  const canvas = $("topic-image");

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return;
  }

  // 元画像の解像度が異なる場合にも対応
  const scaleX = sourceImage.naturalWidth / 768;
  const scaleY = sourceImage.naturalHeight / 1024;

  canvas.width = rect.w * 2;
  canvas.height = rect.h * 2;

  ctx.clearRect(
    0,
    0,
    canvas.width,
    canvas.height
  );

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";

  ctx.drawImage(

    sourceImage,

    rect.x * scaleX,
    rect.y * scaleY,

    rect.w * scaleX,
    rect.h * scaleY,

    0,
    0,

    canvas.width,
    canvas.height

  );

  canvas.setAttribute(
    "aria-label",
    `${topic}のポーズ`
  );

  canvas.hidden = false;

}


// ========================================
// 効果音
// ========================================

function note(
  hz,
  delay,
  duration,
  type = "sine",
  volume = .12
) {

  if (!audio || audio.state !== "running") {
    return;
  }

  const oscillator = audio.createOscillator();

  const gain = audio.createGain();

  const t = audio.currentTime + delay;

  oscillator.type = type;

  oscillator.frequency.value = hz;

  gain.gain.setValueAtTime(.001, t);

  gain.gain.exponentialRampToValueAtTime(
    volume,
    t + .018
  );

  gain.gain.exponentialRampToValueAtTime(
    .001,
    t + duration
  );

  oscillator.connect(gain).connect(
    audio.destination
  );

  activeNotes.add(oscillator);

  oscillator.onended = () => {

    activeNotes.delete(oscillator);

    oscillator.disconnect();

    gain.disconnect();

  };

  oscillator.start(t);

  oscillator.stop(t + duration);

}


// ========================================
// 音声停止
// ========================================

function stopSounds() {

  for (const oscillator of activeNotes) {

    try {

      oscillator.stop();

    } catch {}

  }

  activeNotes.clear();

}


// ========================================
// 正解音
// ========================================

function ping() {

  note(784, 0, .24);

  note(1047, .13, .42);

}


// ========================================
// 残り３秒のカウントダウン音
// ========================================

function countdownSound(seconds) {

  if (seconds === 3) {

    note(660, 0, .20, "sine", .20);

  }

  if (seconds === 2) {

    note(784, 0, .20, "sine", .20);

  }

  if (seconds === 1) {

    note(988, 0, .28, "sine", .22);

  }

}


// ========================================
// 華やかなファンファーレ
// ========================================

function fanfare() {

  if (!audio || audio.state !== "running") {
    return;
  }

  // メインメロディー
  const melody = [

    [523, 0.00, .24],
    [523, 0.20, .20],
    [523, 0.40, .20],

    [659, 0.60, .28],
    [784, 0.85, .32],

    [1047, 1.15, .55],

    [784, 1.65, .20],
    [880, 1.85, .20],

    [988, 2.05, .25],

    [1047, 2.30, .30],
    [1319, 2.55, .30],

    [1568, 2.80, .45],

    [1319, 3.20, .25],
    [1568, 3.45, .25],

    [2093, 3.70, 1.50]

  ];

  // メロディーに厚みを持たせる
  melody.forEach(([hz, time, duration]) => {

    note(
      hz,
      time,
      duration,
      "triangle",
      .13
    );

    note(
      hz / 2,
      time,
      duration,
      "triangle",
      .08
    );

    note(
      hz * 1.003,
      time,
      duration,
      "sine",
      .045
    );

  });


  // 和音
  const chords = [

    [0.00, [262, 330, 392], .50],

    [0.60, [330, 392, 523], .50],

    [1.15, [262, 330, 392, 523], .65],

    [1.85, [294, 370, 440], .50],

    [2.30, [262, 330, 392], .50],

    [2.80, [392, 494, 587], .55],

    [3.70, [262, 330, 392, 523, 659, 784], 1.65]

  ];

  chords.forEach(([time, frequencies, duration]) => {

    frequencies.forEach((hz) => {

      note(
        hz,
        time,
        duration,
        "triangle",
        .055
      );

    });

  });


  // キラキラした高音
  const sparkle = [

    1047,
    1319,
    1568,
    2093,
    2637,
    2093,
    3136,
    2093

  ];

  // 元の高音の並び
  sparkle[5] = 3136;
  sparkle[6] = 2637;

  sparkle.forEach((hz, i) => {

    note(
      hz,
      3.72 + i * .105,
      .55,
      "sine",
      .045
    );

  });

}


// ========================================
// カメラ停止
// ========================================

function stopCamera() {

  stream?.getTracks().forEach((track) => {

    track.stop();

  });

  stream = undefined;

  video.srcObject = null;

}


// ========================================
// 紙吹雪停止
// ========================================

function stopConfetti() {

  cancelAnimationFrame(confettiRaf);

  const canvas = $("confetti");

  const ctx = canvas.getContext("2d");

  if (ctx) {

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    ctx.clearRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

  }

}


// ========================================
// 初期状態に戻す
// ========================================

function reset() {

  run++;

  gameActive = false;

  cancelAnimationFrame(raf);

  stopConfetti();

  stopSounds();

  stopCamera();

  score = 0;

  $("mark").hidden = true;

  $("timer").hidden = true;

  $("timer").classList.remove("warning");

  $("topic-image").hidden = true;

  // 正解後のカウントダウンを消す
  nextCountdown.hidden = true;

  nextCountdown.textContent = "";

  $("result").hidden = true;

  $("home").classList.remove("has-result");

  $("start").disabled = false;

  $("setup").textContent = "";

  $("prompt").textContent = "";

  $("guide").textContent = "";

  show("home");

}


// ========================================
// MediaPipeモデルの読み込み
// ========================================

async function loadPose() {

  if (poseModel) {
    return;
  }

  const vision = await import(`${CDN}/+esm`);

  visionFiles =
    await vision.FilesetResolver.forVisionTasks(
      `${CDN}/wasm`
    );

  poseModel =
    await vision.PoseLandmarker.createFromOptions(
      visionFiles,
      {

        baseOptions: {

          modelAssetPath:
            `${MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`

        },

        runningMode: "VIDEO",

        numPoses: 1,

        minPoseDetectionConfidence: .55,

        minPosePresenceConfidence: .55,

        minTrackingConfidence: .55

      }
    );


  // 手のモデルは後から読み込む
  if (!handModel && !handLoading) {

    handLoading = true;

    vision.HandLandmarker.createFromOptions(
      visionFiles,
      {

        baseOptions: {

          modelAssetPath:
            `${MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`

        },

        runningMode: "VIDEO",

        numHands: 2,

        minHandDetectionConfidence: .60,

        minHandPresenceConfidence: .60

      }

    ).then((model) => {

      handModel = model;

    }).catch((error) => {

      console.warn(
        "手の形の判定を省略します。",
        error
      );

    }).finally(() => {

      handLoading = false;

    });

  }

}


// ========================================
// 座標計算
// ========================================

const dist = (a, b) =>
  Math.hypot(
    a.x - b.x,
    a.y - b.y
  );

const mid = (a, b) => ({

  x: (a.x + b.x) / 2,

  y: (a.y + b.y) / 2

});

const near = (a, b, radius) =>
  dist(a, b) <= radius;

const between = (x, a, b) =>
  x >= Math.min(a, b) &&
  x <= Math.max(a, b);


// ========================================
// 関節角度の計算
// ========================================

function jointAngle(a, b, c) {

  const ux = a.x - b.x;
  const uy = a.y - b.y;

  const vx = c.x - b.x;
  const vy = c.y - b.y;

  const denominator =
    Math.hypot(ux, uy) *
    Math.hypot(vx, vy);

  if (denominator < 1e-6) {
    return 180;
  }

  const cosine =
    (ux * vx + uy * vy) /
    denominator;

  return Math.acos(
    Math.max(-1, Math.min(1, cosine))
  ) * 180 / Math.PI;

}


// ========================================
// 腕の交差判定
// ========================================

function crosses(a, b, c, d) {

  const side = (p, q, r) =>

    (q.x - p.x) * (r.y - p.y) -
    (q.y - p.y) * (r.x - p.x);

  return (

    side(a, b, c) * side(a, b, d) < 0 &&

    side(c, d, a) * side(c, d, b) < 0

  );

}


// ========================================
// 上半身の座標取得
// ========================================

function frameData(result) {

  const raw = result.landmarks?.[0];

  if (!raw) {
    return null;
  }

  const width = video.videoWidth;

  const height = video.videoHeight;

  const p = raw.map((q) => ({

    x: q.x * width,

    y: q.y * height,

    z: (q.z ?? 0) * width,

    confidence: q.visibility ?? 0

  }));


  const visible = (...ids) => ids.every((i) =>

    p[i] &&

    p[i].confidence >= .40 &&

    p[i].x >= 0 &&

    p[i].x <= width &&

    p[i].y >= 0 &&

    p[i].y <= height

  );


  // 顔と両肩が映っていれば判定可能
  if (!visible(0, 11, 12)) {
    return null;
  }

  const shoulder = mid(p[11], p[12]);

  const scale = dist(p[11], p[12]);

  if (scale < 30) {
    return null;
  }


  return {

    p,

    visible,

    shoulder,

    scale,

    world: result.worldLandmarks?.[0]

  };

}


// ========================================
// 添付イラストに合わせたポーズ判定
// ========================================

function poseMatches(topic, f) {

  const {

    p,

    visible,

    shoulder,

    scale: s

  } = f;


  const L = {

    eye: 2,
    ear: 7,

    sh: 11,
    el: 13,
    wr: 15,
    ix: 19,

    hp: 23

  };


  const R = {

    eye: 5,
    ear: 8,

    sh: 12,
    el: 14,
    wr: 16,
    ix: 20,

    hp: 24

  };


  const sides = [L, R];


  const chest = {

    x: shoulder.x,

    y: shoulder.y + .35 * s

  };


  // 手の中心
  const hand = (a) =>

    visible(a.ix)

      ? mid(p[a.wr], p[a.ix])

      : p[a.wr];


  // 肘が曲がっている
  const bent = (a) =>

    jointAngle(
      p[a.sh],
      p[a.el],
      p[a.wr]
    ) < 155;


  // 体の外側
  const outside = (point, reference, a, margin = 0) => {

    const direction =
      Math.sign(p[a.sh].x - shoulder.x);

    return (

      (point.x - reference.x) *
      direction > margin

    );

  };


  // 反対側の腕
  const opposite = (a) =>
    a === L ? R : L;


  // 胸付近の高さ
  const chestHeight = (point) =>

    between(

      point.y,

      shoulder.y - .22 * s,

      shoulder.y + .80 * s

    );


  // 両腕が映っている
  const bothArms =
    visible(13, 14, 15, 16);


  switch (topic) {


    // ------------------------------------
    // うれしい
    // 両手を高く上げる
    // ------------------------------------

    case "うれしい":

      return bothArms && sides.every((a) => {

        const h = hand(a);

        return (

          h.y < shoulder.y - .38 * s &&

          p[a.el].y < shoulder.y + .20 * s &&

          outside(h, shoulder, a, .22 * s)

        );

      });


    // ------------------------------------
    // おこった
    // 胸の前で腕を組む
    // ------------------------------------

    case "おこった": {

      if (!bothArms) {
        return false;
      }

      const leftHand = hand(L);

      const rightHand = hand(R);

      const crossed =

        crosses(
          p[L.el],
          leftHand,
          p[R.el],
          rightHand
        )

        ||

        (

          near(leftHand, p[R.el], .65 * s) &&

          near(rightHand, p[L.el], .65 * s)

        );

      return (

        crossed &&

        sides.every((a) =>

          bent(a) &&

          between(

            hand(a).y,

            shoulder.y + .12 * s,

            shoulder.y + .95 * s

          )

        )

      );

    }


    // ------------------------------------
    // かなしい
    // 片手を目もとに
    // ------------------------------------

    case "かなしい":

      return sides.some((a) => {

        if (!visible(a.eye, a.el, a.wr)) {
          return false;
        }

        const h = hand(a);

        return (

          bent(a) &&

          near(h, p[a.eye], .38 * s) &&

          h.y <= p[a.eye].y + .32 * s &&

          h.y >= p[a.eye].y - .22 * s &&

          p[a.el].y > h.y + .10 * s

        );

      });


    // ------------------------------------
    // くやしい
    // 両手をグーにして力を入れる
    // ------------------------------------

    case "くやしい":

      return (

        bothArms &&

        sides.every((a) =>

          bent(a) &&

          between(

            hand(a).y,

            p[0].y - .12 * s,

            shoulder.y + .35 * s

          ) &&

          p[a.el].y > hand(a).y + .10 * s &&

          outside(hand(a), shoulder, a, .25 * s)

        ) &&

        dist(hand(L), hand(R)) > .65 * s

      );


    // ------------------------------------
    // さみしい
    // 自分を抱きしめる
    // ------------------------------------

    case "さみしい":

      return (

        bothArms &&

        sides.every((a) => {

          const other = opposite(a);

          return (

            bent(a) &&

            near(

              hand(a),

              p[other.sh],

              .55 * s

            ) &&

            hand(a).y < shoulder.y + .46 * s &&

            p[a.el].y > hand(a).y + .12 * s

          );

        })

      );


    // ------------------------------------
    // わくわく
    // 胸の前で両手をグーにする
    // ------------------------------------

    case "わくわく":

      return (

        bothArms &&

        sides.every((a) =>

          bent(a) &&

          between(

            hand(a).y,

            p[0].y + .04 * s,

            shoulder.y + .52 * s

          ) &&

          Math.abs(
            hand(a).x - shoulder.x
          ) < .58 * s &&

          p[a.el].y > hand(a).y + .10 * s

        ) &&

        dist(hand(L), hand(R)) > .20 * s &&

        dist(hand(L), hand(R)) < 1.05 * s

      );


    // ------------------------------------
    // えっへん
    // 腰に手をあて、胸を張る
    // ------------------------------------

    case "えっへん":

      return (

        bothArms &&

        sides.every((a) => {

          const h = hand(a);

          const waist = visible(a.hp)

            ? p[a.hp]

            : {

                x: p[a.sh].x,

                y: shoulder.y + 1.20 * s

              };

          return (

            bent(a) &&

            near(h, waist, .65 * s) &&

            h.y > shoulder.y + .55 * s &&

            outside(
              p[a.el],
              h,
              a,
              .08 * s
            )

          );

        })

      );


    // ------------------------------------
    // いやだ【修正】
    //
    // 体を正面に向けて
    // カメラに向かって
    // 両手をパーにして差し出す
    //
    // 手の形は後からHandLandmarkerで判定
    // ------------------------------------

    case "いやだ": {

      // 両手首がカメラに映っている
      // 腕を前に出した際に肘が隠れてもOK
      if (!visible(15, 16)) {
        return false;
      }


      // 体が正面を向いている
      // 左右の肩の奥行きの差を確認
      const facingFront =

        Math.abs(

          p[L.sh].z - p[R.sh].z

        ) < .65 * s;


      if (!facingFront) {
        return false;
      }


      // 左右の手の位置
      const leftHand = hand(L);

      const rightHand = hand(R);


      // 両手が重なりすぎていない
      const handsSeparated =

        dist(

          leftHand,

          rightHand

        ) > .28 * s;


      if (!handsSeparated) {
        return false;
      }


      // 左右の腕をそれぞれ確認
      return sides.every((a) => {

        const h = hand(a);

        const wrist = p[a.wr];

        const sh = p[a.sh];


        // 手首が肩よりも
        // カメラ側に出ている
        const forward =

          wrist.z < sh.z - .18 * s;


        // 胸から顔付近の高さ
        // 左右の高さが多少ずれていてもOK
        const correctHeight =

          between(

            h.y,

            p[0].y - .30 * s,

            shoulder.y + .80 * s

          );


        // 両手が体の前付近にある
        const inFrontOfBody =

          Math.abs(

            h.x - shoulder.x

          ) < 1.15 * s;


        // 左右の手が交差しすぎていない
        const direction =

          Math.sign(

            sh.x - shoulder.x

          );


        const correctSide =

          (h.x - shoulder.x) *

          direction > -.10 * s;


        return (

          forward &&

          correctHeight &&

          inFrontOfBody &&

          correctSide

        );

      });

    }


    // ------------------------------------
    // こまった
    // 片手を頭の横に
    // ------------------------------------

    case "こまった":

      return sides.some((a) => {

        if (!visible(a.ear, a.el, a.wr)) {
          return false;
        }

        return (

          near(

            hand(a),

            p[a.ear],

            .55 * s

          ) &&

          hand(a).y < p[a.ear].y - .03 * s &&

          bent(a)

        );

      });


    // ------------------------------------
    // ほっとする
    // 両手を胸にあてる
    // ------------------------------------

    case "ほっとする":

      return (

        bothArms &&

        sides.every((a) =>

          bent(a) &&

          near(

            hand(a),

            chest,

            .48 * s

          ) &&

          p[a.el].y > hand(a).y

        ) &&

        dist(hand(L), hand(R)) < .50 * s

      );


    default:

      return false;

  }

}


// ========================================
// グーの判定
// ========================================

function isFist(hand) {

  const span = dist(hand[0], hand[9]);

  if (span < 8) {
    return null;
  }

  let folded = 0;

  let extended = 0;

  const fingers = [

    [5, 6, 8],

    [9, 10, 12],

    [13, 14, 16],

    [17, 18, 20]

  ];


  for (const [base, pip, tip] of fingers) {

    const angle = jointAngle(

      hand[base],

      hand[pip],

      hand[tip]

    );

    if (

      angle < 130 ||

      dist(hand[0], hand[tip]) < 1.03 * span

    ) {

      folded++;

    } else if (

      angle > 155 &&

      dist(hand[0], hand[tip]) > 1.35 * span

    ) {

      extended++;

    }

  }

  if (folded >= 3 && extended === 0) {
    return true;
  }

  if (extended >= 2) {
    return false;
  }

  return null;

}


// ========================================
// 手が開いていないか確認
// ========================================

function fistsNotOpen(f, now) {

  if (!handModel) {
    return true;
  }

  try {

    const hands =

      handModel.detectForVideo(
        video,
        now
      ).landmarks.map(

        (hand) => hand.map((q) => ({

          x: q.x * video.videoWidth,

          y: q.y * video.videoHeight

        }))

      );

    return !hands.some((hand) =>

      Math.min(

        dist(hand[0], f.p[15]),

        dist(hand[0], f.p[16])

      ) < .45 * f.scale &&

      isFist(hand) === false

    );

  } catch (error) {

    console.warn(

      "手の判定を停止し、体の判定を続けます。",

      error

    );

    handModel = undefined;

    return true;

  }

}


// ========================================
// 【追加】「いやだ」専用
// パーになっているか判定
// ========================================

function isOpenPalm(hand) {

  if (!hand || hand.length < 21) {
    return false;
  }


  // 手首から中指の付け根までの長さ
  const span = dist(

    hand[0],

    hand[9]

  );


  // 手が小さすぎる場合は判定しない
  if (span < 8) {
    return false;
  }


  // 人差し指・中指・薬指・小指
  const fingers = [

    [5, 6, 8],

    [9, 10, 12],

    [13, 14, 16],

    [17, 18, 20]

  ];


  let extended = 0;


  for (const [base, pip, tip] of fingers) {

    // 指の曲がり具合
    const angle = jointAngle(

      hand[base],

      hand[pip],

      hand[tip]

    );


    // 手首から指先までの距離
    const tipDistance = dist(

      hand[0],

      hand[tip]

    );


    // 手首から指の中央までの距離
    const pipDistance = dist(

      hand[0],

      hand[pip]

    );


    // 指が伸びている
    // 少し曲がっていても認める
    if (

      angle > 140 &&

      tipDistance > 1.20 * span &&

      tipDistance > pipDistance + .12 * span

    ) {

      extended++;

    }

  }


  // ４本のうち３本以上が伸びていればOK
  // 小指などが多少曲がっていても認める
  if (extended < 3) {
    return false;
  }


  // 人差し指と小指の付け根の間隔
  // 手を横向きにしている場合を除外
  const palmWidth = dist(

    hand[5],

    hand[17]

  );


  if (palmWidth < .38 * span) {
    return false;
  }


  // 親指が手の中に折り込まれていないか
  const thumbDistance = dist(

    hand[4],

    hand[9]

  );


  const thumbOpen =

    thumbDistance > .42 * span;


  return thumbOpen;

}


// ========================================
// 【追加】「いやだ」専用
// 手のひらがカメラを向いているか判定
// ========================================

function palmFacesCamera(hand, direction) {

  const wrist = hand[0];

  const indexBase = hand[5];

  const littleBase = hand[17];


  // 手首から人差し指の付け根へのベクトル
  const ax = indexBase.x - wrist.x;

  const ay = indexBase.y - wrist.y;


  // 手首から小指の付け根へのベクトル
  const bx = littleBase.x - wrist.x;

  const by = littleBase.y - wrist.y;


  // 手のひらの向きを判定
  const cross = ax * by - ay * bx;


  const denominator =

    Math.hypot(ax, ay) *

    Math.hypot(bx, by);


  if (denominator < 1e-6) {
    return false;
  }


  // 手の大きさによる影響をなくす
  const orientation =

    cross / denominator;


  // 左右の手で向きが逆になるため補正
  // 少し斜めを向いていてもOK
  return orientation * direction > .16;

}


// ========================================
// 【追加】「いやだ」専用
// 両手がカメラに向かってパーか確認
// ========================================

function bothHandsOpen(f, now) {

  // 手のモデルの読み込み中は
  // 誤って正解にしない
  if (!handModel) {
    return false;
  }


  try {

    const result =

      handModel.detectForVideo(

        video,

        now

      );


    // 両手が認識されていること
    if (

      !result.landmarks ||

      result.landmarks.length < 2

    ) {

      return false;

    }


    // 手の座標をピクセルに変換
    const hands = result.landmarks.map(

      (hand) => hand.map((q) => ({

        x: q.x * video.videoWidth,

        y: q.y * video.videoHeight,

        z: (q.z ?? 0) * video.videoWidth

      }))

    );


    const handA = hands[0];

    const handB = hands[1];


    // 体の判定で取得した左右の手首
    const leftWrist = f.p[15];

    const rightWrist = f.p[16];


    // 手のモデルの検出順は毎回同じとは限らない
    // 左右の手首との距離で対応させる
    const normalDistance =

      dist(handA[0], leftWrist) +

      dist(handB[0], rightWrist);


    const reverseDistance =

      dist(handA[0], rightWrist) +

      dist(handB[0], leftWrist);


    const leftHand =

      normalDistance <= reverseDistance

        ? handA

        : handB;


    const rightHand =

      normalDistance <= reverseDistance

        ? handB

        : handA;


    // 認識した手が本人の左右の手首付近にある
    const matchDistance = .48 * f.scale;


    if (

      dist(leftHand[0], leftWrist) > matchDistance ||

      dist(rightHand[0], rightWrist) > matchDistance

    ) {

      return false;

    }


    // 左手がパーになっている
    const leftOpen =

      isOpenPalm(leftHand);


    // 右手がパーになっている
    const rightOpen =

      isOpenPalm(rightHand);


    if (!leftOpen || !rightOpen) {
      return false;
    }


    // カメラ画像上の左右の方向
    // CSSの鏡表示ではなく元映像の座標を使用
    const leftDirection = Math.sign(

      f.p[11].x - f.shoulder.x

    );


    const rightDirection = Math.sign(

      f.p[12].x - f.shoulder.x

    );


    // 左の手のひらがカメラ側を向いている
    const leftFacing =

      palmFacesCamera(

        leftHand,

        leftDirection

      );


    // 右の手のひらがカメラ側を向いている
    const rightFacing =

      palmFacesCamera(

        rightHand,

        rightDirection

      );


    // 両手ともパーで
    // 手のひらがカメラ側を向いていたらOK
    return (

      leftOpen &&

      rightOpen &&

      leftFacing &&

      rightFacing

    );


  } catch (error) {

    console.warn(

      "「いやだ」の両手の判定ができませんでした。",

      error

    );

    return false;

  }

}


// ========================================
// カラフルな紙吹雪
// ========================================

function confetti() {

  stopConfetti();

  if (reducedMotion.matches) {
    return;
  }

  const canvas = $("confetti");

  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return;
  }

  const { width, height } =
    canvas.getBoundingClientRect();

  const ratio = Math.min(
    window.devicePixelRatio || 1,
    2
  );

  canvas.width = width * ratio;

  canvas.height = height * ratio;

  ctx.setTransform(
    ratio,
    0,
    0,
    ratio,
    0,
    0
  );


  // カラフルな紙吹雪の色
  const colors = [

    "#ff1744",
    "#ff4081",
    "#ff80ab",
    "#ff9100",
    "#ffd600",
    "#ffee58",
    "#00e676",
    "#00bfa5",
    "#00b0ff",
    "#2979ff",
    "#651fff",
    "#d500f9",
    "#ff6d00"

  ];

  colors.splice(12, 0, "#f50057");


  // 上から降る紙吹雪
  const pieces = Array.from(

    { length: 280 },

    (_, i) => ({

      x: Math.random() * width,

      y: -Math.random() * height * 1.5,

      speed: 130 + Math.random() * 280,

      drift: 15 + Math.random() * 60,

      spin: Math.random() * 14 - 7,

      size: 6 + Math.random() * 12,

      color: colors[i % colors.length],

      shape: Math.floor(Math.random() * 3),

      phase: Math.random() * Math.PI * 2

    })

  );


  // 左右から飛び出す紙吹雪
  const bursts = Array.from(

    { length: 140 },

    (_, i) => {

      const left = i % 2 === 0;

      return {

        x: left ? 0 : width,

        y: height * .90,

        vx:
          (left ? 1 : -1) *
          width *
          (.15 + Math.random() * .48),

        vy:
          -height *
          (.85 + Math.random() * .65),

        gravity: height * 1.15,

        spin: Math.random() * 18 - 9,

        size: 7 + Math.random() * 11,

        color: colors[i % colors.length],

        delay: Math.random() * .65

      };

    }

  );


  const start = performance.now();

  const duration = 7;


  function drawPiece(
    x,
    y,
    angle,
    size,
    color,
    shape
  ) {

    ctx.save();

    ctx.translate(x, y);

    ctx.rotate(angle);

    ctx.fillStyle = color;


    if (shape === 0) {

      // 長方形
      ctx.fillRect(

        -size / 2,

        -size / 4,

        size,

        size * .55

      );

    } else if (shape === 1) {

      // 丸
      ctx.beginPath();

      ctx.arc(

        0,

        0,

        size * .38,

        0,

        Math.PI * 2

      );

      ctx.fill();

    } else {

      // 星
      ctx.beginPath();

      for (let i = 0; i < 10; i++) {

        const angle =
          i * Math.PI / 5 - Math.PI / 2;

        const radius =
          i % 2 === 0

            ? size * .65

            : size * .28;

        const px = Math.cos(angle) * radius;

        const py = Math.sin(angle) * radius;

        if (i === 0) {

          ctx.moveTo(px, py);

        } else {

          ctx.lineTo(px, py);

        }

      }

      ctx.closePath();

      ctx.fill();

    }

    ctx.restore();

  }


  function draw(now) {

    const seconds = (now - start) / 1000;

    ctx.clearRect(
      0,
      0,
      width,
      height
    );


    if (seconds >= duration) {

      ctx.globalAlpha = 1;

      return;

    }


    // 最後にゆっくり消える
    ctx.globalAlpha = Math.min(

      1,

      (duration - seconds) / 1.2

    );


    // 上からの紙吹雪
    pieces.forEach((p) => {

      const x =

        p.x +

        Math.sin(

          seconds * 3 + p.phase

        ) * p.drift;

      let y = p.y + p.speed * seconds;

      const cycle = height * 1.8;

      if (y > height + 20) {

        y =

          ((y + height * .8) % cycle)

          - height * .8;

      }

      drawPiece(

        x,

        y,

        seconds * p.spin + p.phase,

        p.size,

        p.color,

        p.shape

      );

    });


    // 左右からの紙吹雪
    bursts.forEach((p, i) => {

      const t = seconds - p.delay;

      if (t < 0) {
        return;
      }

      const x = p.x + p.vx * t;

      const y =

        p.y +

        p.vy * t +

        .5 * p.gravity * t * t;

      if (y > height + 30) {
        return;
      }

      drawPiece(

        x,

        y,

        t * p.spin,

        p.size,

        p.color,

        i % 3

      );

    });


    confettiRaf = requestAnimationFrame(draw);

  }


  confettiRaf = requestAnimationFrame(draw);

}


// ========================================
// カウントダウンの数字を更新
// ========================================

function updateTimer(seconds) {

  const timer = $("timer");

  timer.hidden = false;

  timer.textContent = seconds;

  timer.classList.remove("warning");


  if (

    seconds <= COUNTDOWN_SOUND_SECONDS &&

    seconds > 0

  ) {

    // 毎秒アニメーションを再実行
    void timer.offsetWidth;

    timer.classList.add("warning");

    countdownSound(seconds);

  }

}


// ========================================
// ゲーム終了
// ========================================

function finishGame() {

  if (!gameActive) {
    return;
  }

  gameActive = false;

  run++;

  cancelAnimationFrame(raf);

  stopSounds();

  stopCamera();

  $("mark").hidden = true;

  $("timer").hidden = true;

  $("topic-image").hidden = true;

  // 正解後のカウントダウンを消す
  nextCountdown.hidden = true;

  nextCountdown.textContent = "";


  // 正解数を画面①に表示
  $("result-count").textContent = score;

  $("result").hidden = false;

  $("home").classList.add("has-result");

  $("setup").textContent = "";

  $("start").disabled = false;


  // 画面①へ戻る
  show("home");


  // ファンファーレ
  fanfare();


  // 紙吹雪
  confetti();

}


// ========================================
// ゲーム本体
// ========================================

function play(token) {

  // 10種類をランダム順に出題
  // すべて出題したら再度並び替える
  let queue = shuffled(TOPICS);

  let questionIndex = 0;

  let current = "";

  let deadline = 0;

  let remaining = -1;

  let matchingSince = null;

  let lastCheck = -Infinity;

  let lastVideoTime = -1;

  let lastGuide = "";

  // １問につき１回だけ正解
  let alreadyCorrect = false;

  let detectionFailed = false;


  // --------------------------------------
  // ヒントの表示
  // --------------------------------------

  function guide(message) {

    if (message !== lastGuide) {

      $("guide").textContent = message;

      lastGuide = message;

    }

  }


  // --------------------------------------
  // 次のお題
  // エンドレスでランダム出題
  // --------------------------------------

  function nextQuestion() {

    if (token !== run || !gameActive) {
      return;
    }


    // 正解表示を消す
    $("mark").hidden = true;


    // 次の問題のカウントダウンを消す
    nextCountdown.hidden = true;

    nextCountdown.textContent = "";


    // 10種類すべて出題したら
    // 再びランダムに並び替える
    if (questionIndex >= queue.length) {

      queue = shuffled(TOPICS);

      questionIndex = 0;


      // 前のお題と同じお題が
      // 連続して出題されることを防ぐ
      if (

        queue.length > 1 &&

        queue[0] === current

      ) {

        const j =
          1 + Math.floor(

            Math.random() * (queue.length - 1)

          );

        [queue[0], queue[j]] =
          [queue[j], queue[0]];

      }

    }


    current = queue[questionIndex];

    questionIndex++;


    // 累計正解数
    $("score").textContent =
      `${score}問正解`;


    // お題の文字
    $("prompt").textContent = current;


    // イラスト
    drawIllustration(current);


    // 対応するヒント
    guide(
      TIPS[TOPICS.indexOf(current)]
    );


    // 状態を初期化
    alreadyCorrect = false;

    matchingSince = null;

    lastCheck = -Infinity;

    lastVideoTime = -1;


    // 10秒のタイマー開始
    remaining = QUESTION_SECONDS;

    updateTimer(remaining);

    deadline =

      performance.now() +

      QUESTION_SECONDS * 1000;


    raf = requestAnimationFrame(check);

  }


  // --------------------------------------
  // 正解処理
  //
  // ① 正解数を１問増やす
  // ② 正解音を鳴らす
  // ③ 「できたね！」を２秒間表示
  // ④ 「次の問題」を表示
  // ⑤ ３・２・１のカウントダウン
  // ⑥ 次のお題を表示
  // --------------------------------------

  async function correct() {

    if (

      alreadyCorrect ||

      token !== run ||

      !gameActive

    ) {

      return;

    }


    // 重複して正解になることを防ぐ
    alreadyCorrect = true;

    matchingSince = null;


    // 正解数を１問増やす
    score++;


    // 累計正解数を表示
    $("score").textContent =
      `${score}問正解`;


    // 現在のお題の10秒タイマーを消す
    $("timer").hidden = true;

    $("timer").classList.remove("warning");


    // ------------------------------------
    // できたね！の表示
    // ------------------------------------

    $("mark").hidden = false;


    // 正解音
    ping();


    // できたね！を２秒間表示
    await wait(CORRECT_DISPLAY_MS);


    // 待機中にゲーム終了した場合は中止
    if (token !== run || !gameActive) {
      return;
    }


    // ------------------------------------
    // 正解表示を消す
    // ------------------------------------

    $("mark").hidden = true;


    // 前のお題のイラストを消す
    $("topic-image").hidden = true;


    // 前のお題のヒントを消す
    guide("");


    // ------------------------------------
    // 左半分に「次の問題」を表示
    // ------------------------------------

    $("prompt").textContent = "次の問題";


    // ------------------------------------
    // 「次の問題」の下に
    // ３秒のカウントダウンを表示
    // ------------------------------------

    nextCountdown.hidden = false;

    for (

      let seconds = NEXT_QUESTION_SECONDS;

      seconds >= 1;

      seconds--

    ) {

      // カウントダウン中に
      // ゲーム終了した場合は中止
      if (token !== run || !gameActive) {
        return;
      }


      // ３・２・１を全角で表示
      nextCountdown.textContent =

        String(seconds).replace(

          /[0-9]/g,

          (number) => String.fromCharCode(

            number.charCodeAt(0) + 0xFEE0

          )

        );


      // １秒間表示
      await wait(1000);

    }


    // ゲーム終了済みの場合は
    // 次のお題を表示しない
    if (token !== run || !gameActive) {
      return;
    }


    // ------------------------------------
    // カウントダウン終了
    // ------------------------------------

    nextCountdown.hidden = true;

    nextCountdown.textContent = "";


    // ------------------------------------
    // 次のお題を表示
    // 新しく10秒のタイマーを開始
    // ------------------------------------

    nextQuestion();

  }


  // --------------------------------------
  // 毎フレームの処理
  // --------------------------------------

  function check() {

    if (token !== run || !gameActive) {
      return;
    }


    // 正解表示中・カウントダウン中は
    // ポーズ判定を行わない
    if (alreadyCorrect) {
      return;
    }


    const now = performance.now();


    // ------------------------------------
    // 10秒経過
    // 正解できなかった場合も次のお題へ
    // ここは従来どおり変更しない
    // ------------------------------------

    if (now >= deadline) {

      $("mark").hidden = true;

      nextQuestion();

      return;

    }


    // ------------------------------------
    // 残り時間
    // ------------------------------------

    const seconds = Math.ceil(

      (deadline - now) / 1000

    );


    if (seconds !== remaining) {

      remaining = seconds;

      updateTimer(remaining);

    }


    // ------------------------------------
    // ポーズ判定
    //
    // iPadへの負荷を抑えるため
    // 毎秒約12回まで判定
    // ------------------------------------

    if (

      !alreadyCorrect &&

      !detectionFailed &&

      now - lastCheck >= 83 &&

      video.readyState >= 2 &&

      video.currentTime !== lastVideoTime

    ) {

      if (now - lastCheck > 350) {

        matchingSince = null;

      }

      lastCheck = now;

      lastVideoTime = video.currentTime;


      try {

        const result =
          poseModel.detectForVideo(
            video,
            now
          );

        const f = frameData(result);


        if (!f) {

          matchingSince = null;

          guide(
            "顔と上半身を カメラに入れてね"
          );

        } else {

          guide(
            TIPS[TOPICS.indexOf(current)]
          );


          let ok = poseMatches(current, f);


          // グーの判定
          if (

            ok &&

            (

              current === "くやしい" ||

              current === "わくわく"

            )

          ) {

            ok = fistsNotOpen(f, now);

          }


          // --------------------------------
          // 【追加】「いやだ」専用
          //
          // 体を正面に向けて
          // 両手を前に出している場合に
          // 両手のパーと手のひらの向きを確認
          // --------------------------------

          if (

            ok &&

            current === "いやだ"

          ) {

            ok = bothHandsOpen(f, now);

          }


          matchingSince = ok

            ? (matchingSince ?? now)

            : null;


          // ポーズを一定時間維持したら正解
          const hold =

            current === "くやしい"

              ? 250

              : 550;


          if (

            matchingSince !== null &&

            now - matchingSince >= hold &&

            performance.now() < deadline

          ) {

            // 正解処理を開始
            correct();


            // 正解表示中とカウントダウン中は
            // 次のフレームの判定を開始しない
            return;

          }

        }

      } catch (error) {

        console.error(error);

        detectionFailed = true;

        matchingSince = null;

        guide(

          "ポーズを読み取れませんでした。ゲームおわり！からやり直してね。"

        );

      }

    }


    raf = requestAnimationFrame(check);

  }


  // 最初のお題
  nextQuestion();

}


// ========================================
// ゲームスタートボタン
// ========================================

$("start").addEventListener("click", async () => {

  const token = ++run;

  $("start").disabled = true;

  stopConfetti();

  stopSounds();

  score = 0;

  gameActive = false;


  // 前回の結果を消す
  $("result").hidden = true;

  $("home").classList.remove("has-result");


  $("setup").textContent =
    "カメラとゲームを 準備しています…";


  // ------------------------------------
  // Safariで音声を使えるようにする
  // ------------------------------------

  try {

    const AudioClass =

      window.AudioContext ||

      window.webkitAudioContext;


    if (AudioClass) {

      audio = audio || new AudioClass();

      audio.resume().catch(console.warn);

    }

  } catch (error) {

    console.warn(

      "音声を有効にできませんでした。",

      error

    );

  }


  try {

    // ------------------------------------
    // カメラの確認
    // ------------------------------------

    if (!navigator.mediaDevices?.getUserMedia) {

      throw new Error("HTTPS_REQUIRED");

    }


    const camera =
      await navigator.mediaDevices.getUserMedia({

        audio: false,

        video: {

          facingMode: "user",

          width: {

            ideal: 640

          },

          height: {

            ideal: 480

          }

        }

      });


    if (token !== run) {

      camera.getTracks().forEach((track) => {

        track.stop();

      });

      return;

    }


    stream = camera;


    // ------------------------------------
    // イラストとポーズモデルを準備
    // ------------------------------------

    await Promise.all([

      loadIllustration(),

      loadPose()

    ]);


    if (token !== run) {
      return;
    }


    // ------------------------------------
    // ゲーム画面の準備
    // ------------------------------------

    video.srcObject = stream;

    $("score").textContent =
      "0問正解";

    $("prompt").textContent = "";

    $("guide").textContent =
      "顔と上半身を カメラに入れてね";

    $("timer").hidden = true;

    $("timer").classList.remove("warning");

    $("topic-image").hidden = true;

    $("mark").hidden = true;


    // 正解後のカウントダウンを初期化
    nextCountdown.hidden = true;

    nextCountdown.textContent = "";


    gameActive = true;


    show("game");


    await video.play();


    if (token !== run) {
      return;
    }


    // ------------------------------------
    // ゲーム開始時のカウントダウン
    // ------------------------------------

    for (const [text, hz, ms] of [

      ["３", 440, 1000],

      ["２", 440, 1000],

      ["１", 440, 1000],

      ["スタート！", 880, 750]

    ]) {

      if (token !== run || !gameActive) {
        return;
      }

      $("prompt").textContent = text;

      note(

        hz,

        0,

        .22,

        "triangle"

      );

      await wait(ms);

    }


    // ------------------------------------
    // ゲーム開始
    // ------------------------------------

    if (token === run && gameActive) {

      play(token);

    }


  } catch (error) {

    if (token !== run) {
      return;
    }

    console.error(error);

    reset();


    if (error.message === "HTTPS_REQUIRED") {

      $("setup").textContent =

        "このページを HTTPS のアドレスで開いてね。";

    } else if (

      error.message === "IMAGE_LOAD_ERROR"

    ) {

      $("setup").textContent =

        "emotions.jpeg が見つかりません。画像のファイル名と保存場所を確認してね。";

    } else if (

      error.name === "NotAllowedError"

    ) {

      $("setup").textContent =

        "Safariで カメラの使用を許可してから、もう一度スタートしてね。";

    } else if (

      error.name === "NotFoundError" ||

      error.name === "NotReadableError"

    ) {

      $("setup").textContent =

        "カメラが使えません。ほかのアプリを閉じて、もう一度ためしてね。";

    } else {

      $("setup").textContent =

        "ゲームを準備できませんでした。インターネット接続を確認してね。";

    }

  }

});


// ========================================
// ゲームおわり！ボタン
// ========================================

$("back").addEventListener("click", () => {

  finishGame();

});


// ========================================
// ページを離れるとき
// ========================================

window.addEventListener("pagehide", reset);
