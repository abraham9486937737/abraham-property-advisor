(function () {
  'use strict';

  const DEFAULT_PUBLIC_URL = 'https://abraham9486937737.github.io/abraham-property-advisor/';
  const VCARD_CONTENT = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'N:Ponnuraj;Abraham;;;',
    'FN:Abraham Ponnuraj',
    'NICKNAME:Abraham Property Advisor',
    'ORG:Dream Villa Makers',
    'TITLE:Abraham Property Advisor',
    'TEL;TYPE=CELL,VOICE:+917558180592',
    'ADR;TYPE=WORK:;;Coimbatore;Tamil Nadu;;India',
    'URL:https://www.facebook.com/share/197PxSJahW/',
    'NOTE:Abraham Property Advisor | Dream Villa Makers | Real Estate - Residential Plots, Villas, and Property Investments in Coimbatore, Tamil Nadu, India.',
    'END:VCARD'
  ].join('\r\n');

  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-visible');
    }, 3200);
  }

  function getActiveCardUrl() {
    const { protocol, hostname, origin, pathname } = window.location;
    const isPublicHttp =
      (protocol === 'https:' || protocol === 'http:') &&
      hostname !== 'localhost' &&
      hostname !== '127.0.0.1' &&
      !hostname.endsWith('.local');

    if (isPublicHttp) {
      const cleanPath = pathname.endsWith('index.html')
        ? pathname.slice(0, -'index.html'.length)
        : pathname;
      return origin + cleanPath;
    }
    return DEFAULT_PUBLIC_URL;
  }

  const cardUrl = getActiveCardUrl();
  const liveCardUrlEl = document.getElementById('liveCardUrl');
  if (liveCardUrlEl) {
    liveCardUrlEl.textContent = cardUrl;
  }

  // Render live SVG QR code if AbrahamQR is available
  const qrContainer = document.getElementById('qrContainer');
  if (qrContainer && window.AbrahamQR) {
    try {
      const svgMarkup = window.AbrahamQR.toSVG(cardUrl, {
        margin: 2,
        fg: '#072140',
        bg: '#FFFFFF'
      });
      qrContainer.innerHTML = svgMarkup;
    } catch (err) {
      // Keep fallback PNG if encoding fails
    }
  }

  // Download high-resolution PNG QR code
  const downloadQrBtn = document.getElementById('btnDownloadQr');
  if (downloadQrBtn) {
    downloadQrBtn.addEventListener('click', () => {
      if (window.AbrahamQR) {
        try {
          const canvas = document.createElement('canvas');
          window.AbrahamQR.toCanvas(canvas, cardUrl, {
            scale: 16,
            margin: 3,
            pad: 36,
            fg: '#072140',
            bg: '#FFFFFF',
            borderColor: '#D2A642'
          });
          const link = document.createElement('a');
          link.href = canvas.toDataURL('image/png');
          link.download = 'abraham-property-advisor-qr.png';
          document.body.appendChild(link);
          link.click();
          link.remove();
          showToast('QR code downloaded!');
          return;
        } catch (err) {
          // Fallback below
        }
      }
      const fallback = document.createElement('a');
      fallback.href = 'assets/abraham-property-advisor-qr.png';
      fallback.download = 'abraham-property-advisor-qr.png';
      document.body.appendChild(fallback);
      fallback.click();
      fallback.remove();
      showToast('QR code downloaded!');
    });
  }

  // Save VCF contact feedback + reliable Blob fallback for file:// or mobile
  function handleSaveContact(e) {
    if (window.location.protocol === 'file:') {
      e.preventDefault();
      const blob = new Blob([VCARD_CONTENT], { type: 'text/vcard;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'Abraham-Property-Advisor.vcf';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    }
    showToast('Contact card saved — open the VCF file to add Abraham Ponnuraj.');
  }

  const saveBtnPrimary = document.getElementById('btnSaveContact');
  const saveBtnSecondary = document.getElementById('btnSaveContactSecondary');
  if (saveBtnPrimary) saveBtnPrimary.addEventListener('click', handleSaveContact);
  if (saveBtnSecondary) saveBtnSecondary.addEventListener('click', handleSaveContact);

  // Share / Copy Card Link
  async function handleShare() {
    const shareData = {
      title: 'Abraham Property Advisor — Dream Villa Makers',
      text: 'Discover residential plots, villas, and property investments in Coimbatore with Abraham Ponnuraj (+91 75581 80592).',
      url: cardUrl
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(cardUrl);
        showToast('Digital card link copied to clipboard!');
        return;
      } catch (err) {
        // Fallback below
      }
    }

    const input = document.createElement('input');
    input.value = cardUrl;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    input.remove();
    showToast('Digital card link copied!');
  }

  const shareTopBtn = document.getElementById('shareTopBtn');
  const copyShareBtn = document.getElementById('btnCopyShare');
  if (shareTopBtn) shareTopBtn.addEventListener('click', handleShare);
  if (copyShareBtn) copyShareBtn.addEventListener('click', handleShare);

  // Show floating WhatsApp pill after scrolling past hero buttons
  const floatingWa = document.querySelector('.floating-whatsapp');
  if (floatingWa) {
    const toggleFloatingWa = () => {
      if (window.scrollY > 260) {
        floatingWa.classList.add('is-visible');
      } else {
        floatingWa.classList.remove('is-visible');
      }
    };
    window.addEventListener('scroll', toggleFloatingWa, { passive: true });
    toggleFloatingWa();
  }
})();
