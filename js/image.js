(function () {
  'use strict';

  /**
   * 사진을 올리기 전에 브라우저 안에서만 처리합니다.
   *  1. 긴 쪽을 최대 1600px로 줄입니다. (원본보다 키우지는 않음)
   *  2. 캔버스에 다시 그려 JPEG로 새로 저장합니다.
   *     → EXIF(GPS 위치, 촬영 기기, 시각 등)가 모두 사라집니다.
   *  3. 결과가 크면 품질과 크기를 한 단계씩 더 줄입니다.
   * 원본 파일은 서버로 보내지 않습니다.
   */

  const MAX_EDGE = 1600;
  const TARGET_BYTES = 900 * 1024;
  const MAX_INPUT_BYTES = 30 * 1024 * 1024;
  const ACCEPTED_MIME = [
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
  ];
  const ACCEPTED_EXT = /\.(jpe?g|png|webp|heic|heif)$/i;
  const HEIC_LIB_URL = './vendor/heic2any.min.js';

  function userError(message, cause) {
    const err = new Error(message);
    err.userMessage = true;
    if (cause) err.cause = cause;
    return err;
  }

  function isHeicFile(file) {
    const type = String((file && file.type) || '').toLowerCase();
    const name = String((file && file.name) || '');
    return type === 'image/heic' || type === 'image/heif' || /\.(heic|heif)$/i.test(name);
  }

  function heicHelpMessage() {
    return (
      '이 브라우저에서는 아이폰 HEIC 사진을 열지 못해요. ' +
      '아이폰 사진 앱에서 JPG(또는 ‘호환성 높음’)로 바꿔 올리거나, 크롬·사파리 최신 버전에서 다시 시도해 주세요.'
    );
  }

  /* HEIC를 바로 읽지 못하는 브라우저에서만 변환 도구를 불러옵니다. (필요할 때 한 번만) */
  let heicLibPromise = null;

  function loadHeicLib() {
    if (typeof window.heic2any === 'function') return Promise.resolve(window.heic2any);
    if (heicLibPromise) return heicLibPromise;

    heicLibPromise = new Promise(function (resolve, reject) {
      const script = document.createElement('script');
      let settled = false;
      const timer = window.setTimeout(function () {
        if (settled) return;
        settled = true;
        heicLibPromise = null;
        reject(userError(heicHelpMessage()));
      }, 20000);

      script.src = HEIC_LIB_URL;
      script.async = true;
      script.onload = function () {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (typeof window.heic2any === 'function') {
          resolve(window.heic2any);
        } else {
          heicLibPromise = null;
          reject(userError(heicHelpMessage()));
        }
      };
      script.onerror = function () {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        heicLibPromise = null;
        reject(userError('HEIC 사진을 바꾸는 도구를 불러오지 못했어요. 인터넷 연결을 확인하거나 JPG 사진으로 올려 주세요.'));
      };
      document.head.appendChild(script);
    });
    return heicLibPromise;
  }

  async function convertHeicToJpeg(file) {
    let heic2any;
    try {
      heic2any = await loadHeicLib();
    } catch (err) {
      if (err && err.userMessage) throw err;
      throw userError(heicHelpMessage(), err);
    }

    let converted;
    try {
      converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
    } catch (err) {
      console.warn('[image] HEIC 변환 실패', err);
      throw userError(
        '아이폰 HEIC 사진을 읽지 못했어요. 사진이 손상됐거나 다른 형식일 수 있어요. 사진 앱에서 JPG로 바꿔 올려 주세요.',
        err
      );
    }
    const blob = Array.isArray(converted) ? converted[0] : converted;
    if (!blob || !blob.size) throw userError(heicHelpMessage());
    return blob;
  }

  function validateFile(file) {
    if (!file) throw userError('사진을 골라 주세요.');
    const type = String(file.type || '').toLowerCase();
    const name = String(file.name || '');
    const okType = ACCEPTED_MIME.indexOf(type) !== -1 || (!type && ACCEPTED_EXT.test(name));
    if (!okType) throw userError('JPG, PNG, HEIC 사진만 올릴 수 있어요.');
    if (file.size === 0) throw userError('빈 파일이에요. 다른 사진을 골라 주세요.');
    if (file.size > MAX_INPUT_BYTES) {
      throw userError('사진 파일이 너무 커요. 30MB 이하 사진을 골라 주세요.');
    }
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      let settled = false;

      function revoke() {
        URL.revokeObjectURL(url);
      }

      const timer = window.setTimeout(function () {
        if (settled) return;
        settled = true;
        revoke();
        reject(userError('사진을 읽는 데 시간이 너무 오래 걸려요. 다른 사진으로 시도해 주세요.'));
      }, 20000);

      img.onload = function () {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve({ img: img, revoke: revoke });
      };

      img.onerror = function () {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        revoke();
        reject(userError('사진을 읽을 수 없어요. JPG나 PNG로 저장한 사진을 올려 주세요.'));
      };

      img.decoding = 'async';
      img.src = url;
    });
  }

  function encodeJpeg(img, width, height, quality) {
    return new Promise(function (resolve, reject) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      let ctx;
      try {
        ctx = canvas.getContext('2d');
      } catch (err) {
        reject(userError('이 브라우저에서는 사진을 줄일 수 없어요.', err));
        return;
      }
      if (!ctx) {
        reject(userError('이 브라우저에서는 사진을 줄일 수 없어요.'));
        return;
      }
      if (typeof canvas.toBlob !== 'function') {
        reject(userError('이 브라우저에서는 사진을 처리할 수 없어요.'));
        return;
      }

      // 투명한 PNG도 JPEG에서 검게 변하지 않도록 흰 바탕을 먼저 칠합니다.
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // drawImage로 다시 그리는 순간 EXIF/GPS 같은 메타데이터는 전달되지 않습니다.
      ctx.drawImage(img, 0, 0, width, height);

      // toBlob('image/jpeg')은 캔버스 내용만 새 JPEG로 부호화하며 EXIF를 넣지 않습니다.
      canvas.toBlob(
        function (blob) {
          if (!blob) {
            reject(userError('사진을 저장하지 못했어요. 다른 사진으로 시도해 주세요.'));
            return;
          }
          resolve(blob);
        },
        'image/jpeg',
        quality
      );
    });
  }

  /**
   * 사진 읽기. 브라우저가 아이폰 HEIC 사진을 바로 열지 못하면
   * 같은 브라우저 안에서 JPG로 바꾼 뒤 다시 읽습니다. (서버로 원본을 보내지 않음)
   */
  async function loadAnyImage(file) {
    try {
      return await loadImage(file);
    } catch (err) {
      if (!isHeicFile(file)) throw err;
      const jpegBlob = await convertHeicToJpeg(file);
      return loadImage(jpegBlob);
    }
  }

  async function processImage(file) {
    validateFile(file);

    const loaded = await loadAnyImage(file);
    const img = loaded.img;

    try {
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) {
        throw userError('사진 크기를 읽지 못했어요. 다른 사진으로 시도해 주세요.');
      }

      const longEdge = Math.max(srcW, srcH);
      const attempts = [
        { edge: Math.min(MAX_EDGE, longEdge), quality: 0.84 },
        { edge: Math.min(MAX_EDGE, longEdge), quality: 0.74 },
        { edge: Math.min(1280, longEdge), quality: 0.78 },
        { edge: Math.min(1024, longEdge), quality: 0.72 },
      ];

      let best = null;
      for (let i = 0; i < attempts.length; i += 1) {
        const attempt = attempts[i];
        const scale = attempt.edge / longEdge;
        const width = Math.max(1, Math.round(srcW * scale));
        const height = Math.max(1, Math.round(srcH * scale));
        const blob = await encodeJpeg(img, width, height, attempt.quality);
        best = { blob: blob, width: width, height: height };
        if (blob.size <= TARGET_BYTES) break;
      }

      return {
        blob: best.blob,
        width: best.width,
        height: best.height,
        bytes: best.blob.size,
        originalWidth: srcW,
        originalHeight: srcH,
      };
    } finally {
      loaded.revoke();
    }
  }

  window.Barter = window.Barter || {};
  window.Barter.image = Object.freeze({
    processImage: processImage,
    validateFile: validateFile,
    isHeicFile: isHeicFile,
    MAX_INPUT_BYTES: MAX_INPUT_BYTES,
    TARGET_BYTES: TARGET_BYTES,
  });
})();
