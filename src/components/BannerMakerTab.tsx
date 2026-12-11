import React, { useEffect, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
import {
  Camera,
  Circle,
  Download,
  Loader2,
  MessageCircle,
  RotateCcw,
  Sparkles,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AppConfig, BannerPrefill, DonationType } from '../types';
import {
  buildWhatsAppUrl,
  compressImageFile,
  DEFAULT_HERO_BANNER,
  formatINR,
  getTodayDDMMYYYY,
} from '../utils/helpers';

interface BannerMakerTabProps {
  appConfig: AppConfig;
  prefill: BannerPrefill | null;
}

type FrameShape = 'rectangle' | 'rounded' | 'circle';

const BLESSING_PRESETS = [
  {
    label: 'व्यापार एवं परिवार के लिए',
    text: 'ओटला बावसी से मंगलकामना है कि आपके व्यवसाय को दिन-दूनी रात-चौगुनी उन्नति मिले तथा आपके परिवार पर सदैव सुख-समृद्धि और आशीर्वाद बना रहे।',
  },
  {
    label: 'स्वास्थ्य एवं सुख-शांति के लिए',
    text: 'ओटला बावसी की असीम कृपा से आपका एवं आपके समस्त परिवार का स्वास्थ्य उत्तम रहे तथा घर-परिवार में सदैव सुख, शांति और आनंद का वास रहे।',
  },
  {
    label: 'उज्ज्वल भविष्य के लिए',
    text: 'आपके इस पावन सहयोग के लिए कोटि-कोटि धन्यवाद। ओटला बावसी से प्रार्थना है कि आपका जीवन सदैव यश, कीर्ति और उज्ज्वल भविष्य से आलोकित रहे।',
  },
];

export const BannerMakerTab: React.FC<BannerMakerTabProps> = ({ appConfig, prefill }) => {
  const [headerBannerUrl, setHeaderBannerUrl] = useState<string>(
    appConfig.heroBannerUrl || DEFAULT_HERO_BANNER
  );
  const [donorPhotoUrl, setDonorPhotoUrl] = useState<string>('');
  const [frameShape, setFrameShape] = useState<FrameShape>('rounded');
  const [photoZoom, setPhotoZoom] = useState<number>(1);
  const [heading, setHeading] = useState('🙏 हार्दिक आभार एवं धन्यवाद 🙏');
  const [donorName, setDonorName] = useState('श्री बद्रीलाल जी पाटीदार');
  const [village, setVillage] = useState('नयागांव');
  const [donationType, setDonationType] = useState<DonationType>('money');
  const [amount, setAmount] = useState('5100');
  const [itemName, setItemName] = useState('');
  const [itemQuantity, setItemQuantity] = useState('');
  const [purpose, setPurpose] = useState('मंदिर विकास एवं आरती सहयोग');
  const [date, setDate] = useState(getTodayDDMMYYYY());
  const [blessingMessage, setBlessingMessage] = useState(BLESSING_PRESETS[0].text);
  const [exporting, setExporting] = useState(false);

  const bannerUploadRef = useRef<HTMLInputElement>(null);
  const donorPhotoRef = useRef<HTMLInputElement>(null);
  const posterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefill) {
      setDonorName(prefill.donorName);
      setVillage(prefill.village);
      setDonationType(prefill.donationType);
      setAmount(prefill.amount);
      setItemName(prefill.itemName);
      setItemQuantity(prefill.itemQuantity);
      setPurpose(prefill.purpose);
      setDate(prefill.date);
      setDonorPhotoUrl(prefill.photoUrl || '');
      setPhotoZoom(1);
    }
  }, [prefill]);

  const handleHeaderBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1400, 950, 0.88, 320000);
      setHeaderBannerUrl(compressed);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'बैनर अपलोड विफल');
    } finally {
      if (bannerUploadRef.current) bannerUploadRef.current.value = '';
    }
  };

  const handleDonorPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 1200, 1200, 0.88, 280000);
      setDonorPhotoUrl(compressed);
      setPhotoZoom(1);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'फ़ोटो अपलोड विफल');
    } finally {
      if (donorPhotoRef.current) donorPhotoRef.current.value = '';
    }
  };

  const captureHDPosterBlob = async (): Promise<Blob> => {
    if (!posterRef.current) throw new Error('Poster container unavailable');
    const blob = await toBlob(posterRef.current, {
      pixelRatio: 3,
      cacheBust: true,
      backgroundColor: '#FFFBEB',
    });
    if (!blob) throw new Error('HD पोस्टर बनाने में त्रुटि हुई');
    return blob;
  };

  const handleDownloadPoster = async () => {
    setExporting(true);
    try {
      const blob = await captureHDPosterBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Otla_Bavsi_HD_${(donorName || 'Donor').replace(/\s+/g, '_')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'HD पोस्टर डाउनलोड विफल रहा');
    } finally {
      setExporting(false);
    }
  };

  const handleShareWhatsAppImage = async () => {
    setExporting(true);
    try {
      const blob = await captureHDPosterBlob();
      const file = new File([blob], 'Otla_Bavsi_Abhar_Poster.png', { type: 'image/png' });
      const text = [
        `🙏 *ओटला बावसी मित्र मंडल पाटीदार, नयागांव* 🙏`,
        `*${heading}*`,
        `दानदाता: *${donorName}* (निवासी: ${village})`,
        donationType === 'money'
          ? `सहयोग राशि: *₹${Number(amount || 0).toLocaleString('en-IN')}/-*`
          : `सप्रेम भेंट: *${itemName}* (${itemQuantity})`,
        purpose ? `उद्देश्य: ${purpose}` : '',
        `दिनांक: ${date}`,
        blessingMessage.trim() ? `\n_${blessingMessage.trim()}_` : '',
        `\nनिवेदक: समस्त ग्रामवासी एवं ओटला बावसी मित्र मंडल, नयागांव`,
      ]
        .filter(Boolean)
        .join('\n');

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'हार्दिक आभार पोस्टर',
          text,
        });
      } else {
        window.location.assign(buildWhatsAppUrl('', text));
      }
    } catch {
      // Cancelled share
    } finally {
      setExporting(false);
    }
  };

  const frameClass =
    frameShape === 'circle'
      ? 'rounded-full aspect-square max-w-[240px]'
      : frameShape === 'rounded'
      ? 'rounded-2xl max-w-[360px] h-[250px]'
      : 'rounded-none max-w-[360px] h-[250px]';

  return (
    <div className="space-y-5">
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172554]">
              HD आभार एवं दान बैनर मेकर (Full Photo + WhatsApp Share)
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              बिना फोटो कटे (Full Photo Fit), ज़ूम व फ्रेम विकल्पों और शुभकामना संदेश के साथ HD पोस्टर बनाएं
            </p>
          </div>
          <div className="flex items-center gap-2">
            {headerBannerUrl !== DEFAULT_HERO_BANNER && (
              <button
                type="button"
                onClick={() => setHeaderBannerUrl(DEFAULT_HERO_BANNER)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                डिफ़ॉल्ट बैनर
              </button>
            )}
            <button
              type="button"
              onClick={() => bannerUploadRef.current?.click()}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172554] cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              Edit Banner
            </button>
            <input
              ref={bannerUploadRef}
              type="file"
              accept="image/*"
              onChange={handleHeaderBannerUpload}
              className="hidden"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Controls */}
        <div className="lg:col-span-5 bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
          <h3 className="text-base font-bold text-[#172554] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#B91C1C]" />
            पोस्टर व फोटो सेटिंग्स
          </h3>

          {/* Photo Upload + Frame Shape + Zoom */}
          <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#D4AF37]/50 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#172554]">दानदाता की पूरी फोटो (Full Photo)</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => donorPhotoRef.current?.click()}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {donorPhotoUrl ? 'फोटो बदलें' : 'फोटो अपलोड करें'}
                </button>
                {donorPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setDonorPhotoUrl('')}
                    className="text-xs font-semibold text-[#B91C1C] cursor-pointer"
                  >
                    हटाएं
                  </button>
                )}
              </div>
              <input
                ref={donorPhotoRef}
                type="file"
                accept="image/*"
                onChange={handleDonorPhotoUpload}
                className="hidden"
              />
            </div>

            {/* Frame Toggle */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setFrameShape('rectangle')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                  frameShape === 'rectangle'
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-stone-700 border-stone-300'
                }`}
              >
                <Square className="w-3.5 h-3.5" />
                Rectangle
              </button>
              <button
                type="button"
                onClick={() => setFrameShape('rounded')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                  frameShape === 'rounded'
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-stone-700 border-stone-300'
                }`}
              >
                <Square className="w-3.5 h-3.5 rounded-xs" />
                Rounded
              </button>
              <button
                type="button"
                onClick={() => setFrameShape('circle')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border text-xs font-semibold cursor-pointer ${
                  frameShape === 'circle'
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-stone-700 border-stone-300'
                }`}
              >
                <Circle className="w-3.5 h-3.5" />
                Circle
              </button>
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-stone-600">
                फोटो ज़ूम: <span className="font-mono-num">{Math.round(photoZoom * 100)}%</span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPhotoZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 cursor-pointer"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoZoom(1)}
                  className="min-h-[36px] px-2.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  100%
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoZoom((z) => Math.min(2.0, Number((z + 0.1).toFixed(1))))}
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-stone-50 cursor-pointer"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              आभार शीर्षक
            </label>
            <input
              type="text"
              value={heading}
              onChange={(e) => setHeading(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                दानदाता का नाम
              </label>
              <input
                type="text"
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">गाँव</label>
              <input
                type="text"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1.5">दान प्रकार</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDonationType('money')}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                  donationType === 'money'
                    ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                    : 'bg-white text-stone-700 border-stone-300'
                }`}
              >
                सहयोग राशि (₹)
              </button>
              <button
                type="button"
                onClick={() => setDonationType('item')}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                  donationType === 'item'
                    ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                    : 'bg-white text-stone-700 border-stone-300'
                }`}
              >
                वस्तु भेंट (Item)
              </button>
            </div>
          </div>

          {donationType === 'money' ? (
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">सहयोग राशि (₹)</label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">वस्तु</label>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="घी / अनाज / टेंट"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">मात्रा</label>
                <input
                  type="text"
                  value={itemQuantity}
                  onChange={(e) => setItemQuantity(e.target.value)}
                  placeholder="15 किलोग्राम"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">उद्देश्य</label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">दिनांक</label>
              <input
                type="text"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
              />
            </div>
          </div>

          {/* Editable Blessing Message + Quick Preset Templates */}
          <div className="space-y-2 pt-1">
            <label
              htmlFor="blessing-message"
              className="block text-xs font-bold text-[#172554]"
            >
              शुभकामना संदेश (Blessing Message)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {BLESSING_PRESETS.map((preset) => {
                const isSelected = blessingMessage === preset.text;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setBlessingMessage(preset.text)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                        : 'bg-[#FFFBEB] text-[#172554] border-[#D4AF37] hover:bg-amber-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <textarea
              id="blessing-message"
              rows={3}
              value={blessingMessage}
              onChange={(e) => setBlessingMessage(e.target.value)}
              placeholder="अपना शुभकामना या आभार संदेश हिंदी या English में लिखें..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 pt-2">
            <button
              type="button"
              onClick={handleDownloadPoster}
              disabled={exporting}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-bold hover:bg-[#991B1B] cursor-pointer shadow-xs"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              📥 HD पोस्टर डाउनलोड करें
            </button>
            <button
              type="button"
              onClick={handleShareWhatsAppImage}
              disabled={exporting}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#16A34A] text-white text-sm font-bold hover:bg-[#15803D] cursor-pointer shadow-xs"
            >
              <MessageCircle className="w-4 h-4" />
              📲 WhatsApp पर इमेज शेयर करें
            </button>
          </div>
        </div>

        {/* Live HD Poster Canvas DOM (explicit hex colors for crisp html-to-image export) */}
        <div className="lg:col-span-7 bg-white border border-[#D4AF37]/60 rounded-2xl p-3 sm:p-5 shadow-sm">
          <p className="text-xs font-semibold text-stone-500 mb-3">
            HD पोस्टर लाइव पूर्वावलोकन (Scale 3x Export)
          </p>

          <div
            ref={posterRef}
            style={{
              backgroundColor: '#FFFBEB',
              borderColor: '#B91C1C',
              borderWidth: '6px',
              borderStyle: 'solid',
              borderRadius: '14px',
              padding: '8px',
            }}
          >
            <div
              style={{
                borderColor: '#D4AF37',
                borderWidth: '3px',
                borderStyle: 'solid',
                borderRadius: '10px',
                padding: '14px',
                backgroundColor: '#FFFBEB',
                textAlign: 'center',
              }}
            >
              {/* Permanent Header Template */}
              <div style={{ width: '100%', backgroundColor: '#FFFBEB', marginBottom: '12px' }}>
                <img
                  src={headerBannerUrl || DEFAULT_HERO_BANNER}
                  alt="ओटला बावसी मित्र मंडल नयागांव"
                  crossOrigin="anonymous"
                  referrerPolicy="no-referrer"
                  style={{
                    width: '100%',
                    maxHeight: '240px',
                    objectFit: 'contain',
                    display: 'block',
                    margin: '0 auto',
                  }}
                />
              </div>

              <div
                style={{
                  borderTop: '2px solid #D4AF37',
                  paddingTop: '12px',
                  marginBottom: '12px',
                }}
              >
                <div
                  style={{
                    fontSize: '18px',
                    fontWeight: 800,
                    color: '#B91C1C',
                  }}
                >
                  {heading || '🙏 हार्दिक आभार एवं धन्यवाद 🙏'}
                </div>
              </div>

              {/* Full Photo Frame (object-fit: contain, Zoomable, Rectangle/Rounded/Circle) */}
              <div
                className={`mx-auto overflow-hidden flex items-center justify-center ${frameClass}`}
                style={{
                  width: '100%',
                  backgroundColor: '#FFFFFF',
                  border: '4px solid #D4AF37',
                  boxShadow: '0 0 0 3px #B91C1C',
                  marginBottom: '14px',
                }}
              >
                {donorPhotoUrl ? (
                  <img
                    src={donorPhotoUrl}
                    alt={donorName}
                    crossOrigin="anonymous"
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                      transform: `scale(${photoZoom})`,
                      transformOrigin: 'center center',
                      transition: 'transform 150ms ease',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: '#FEF9E7',
                      color: '#B91C1C',
                      fontSize: '36px',
                      fontWeight: 700,
                    }}
                  >
                    <span>🙏</span>
                    <span style={{ fontSize: '12px', color: '#57534E', marginTop: '6px' }}>
                      दानदाता फोटो यहाँ दिखेगी
                    </span>
                  </div>
                )}
              </div>

              {/* Donor Name & Village */}
              <div style={{ marginBottom: '12px' }}>
                <div
                  style={{
                    fontSize: '24px',
                    fontWeight: 800,
                    color: '#1E3A8A',
                    lineHeight: 1.25,
                  }}
                >
                  {donorName || 'दानदाता का नाम'}
                </div>
                <div
                  style={{
                    fontSize: '14px',
                    fontWeight: 700,
                    color: '#44403C',
                    marginTop: '4px',
                  }}
                >
                  निवासी: {village || 'नयागांव'}
                </div>
              </div>

              {/* Bright Red / Yellow Ribbon Strip */}
              <div
                style={{
                  display: 'inline-block',
                  backgroundColor: '#B91C1C',
                  color: '#FFFFFF',
                  border: '3px solid #FACC15',
                  borderRadius: '9999px',
                  padding: '8px 24px',
                  fontSize: '18px',
                  fontWeight: 800,
                  marginBottom: '10px',
                }}
              >
                {donationType === 'money'
                  ? `सहयोग राशि: ${formatINR(Number(amount) || 0)}/-`
                  : `सप्रेम भेंट: ${itemName || 'सामग्री'} (${itemQuantity || '1'})`}
              </div>

              {/* Date & Purpose */}
              <div
                style={{
                  fontSize: '13px',
                  fontWeight: 600,
                  color: '#1E3A8A',
                  marginBottom: '12px',
                }}
              >
                {purpose ? `उद्देश्य: ${purpose}  ·  ` : ''}दिनांक: {date}
              </div>

              {/* Softly Tinted Cream / Golden-Bordered Blessing Quote Box */}
              {blessingMessage.trim() && (
                <div
                  style={{
                    backgroundColor: '#FEF3C7',
                    border: '2px solid #D4AF37',
                    borderRadius: '12px',
                    padding: '10px 14px',
                    marginBottom: '14px',
                    color: '#7F1D1D',
                    fontSize: '13.5px',
                    fontWeight: 700,
                    lineHeight: 1.55,
                    textAlign: 'center',
                    whiteSpace: 'pre-line',
                  }}
                >
                  “{blessingMessage.trim()}”
                </div>
              )}

              {/* Footer */}
              <div
                style={{
                  backgroundColor: '#1E3A8A',
                  color: '#FACC15',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontSize: '13px',
                  fontWeight: 700,
                }}
              >
                निवेदक: समस्त ग्रामवासी एवं ओटला बावसी मित्र मंडल, नयागांव
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
