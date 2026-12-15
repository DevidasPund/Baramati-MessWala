import React from 'react';
import { Link } from 'react-router-dom';
import { Utensils, MapPin, Phone, Mail, Clock, Instagram, MessageCircle } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export const Footer = () => {
  const { isMarathi } = useLanguage();
  return (
    <footer id="contact" className="bg-[#123F30] text-[#FAF6ED] pt-16 pb-12 border-t border-[#205D48]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          
          {/* Brand Info & Official Logo */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="relative w-12 h-12 flex items-center justify-center shrink-0">
                <img
                  src="/images/baramati-logo.png"
                  alt={isMarathi ? 'बारामती मेसवाला अधिकृत लोगो' : 'Baramati Messwala Official Logo'}
                  className="w-12 h-12 object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    if (e.currentTarget.nextElementSibling) {
                      e.currentTarget.nextElementSibling.style.display = 'flex';
                    }
                  }}
                />
                <div
                  style={{ display: 'none' }}
                  className="w-12 h-12 rounded-xl bg-[#205D48] border border-[#FFC94A]/40 flex-col items-center justify-center text-white shadow-md"
                >
                  <span className="text-[9px] font-black tracking-tight text-[#FFC94A] leading-none">BM</span>
                  <Utensils className="w-4 h-4 text-white mt-0.5" />
                </div>
              </div>
              <div>
                <span className="text-xl font-black text-[#FAF6ED] tracking-tight font-marathi">
                  {isMarathi ? 'बारामती मेसवाला' : 'Baramati Messwala'}
                </span>
                <span className="block text-xs text-[#FFC94A] font-bold font-sans">
                  MessMate
                </span>
              </div>
            </div>

            <p className="text-sm text-[#FAF6ED]/85 leading-relaxed font-marathi">
              {isMarathi
                ? 'घरासारखी अस्सल आणि रुचकर चव, शुद्ध व स्वच्छ वातावरणात बनवलेले पौष्टिक जेवण. विद्यार्थी, नोकरदार व व्यावसायिकांसाठी दर्जेदार मेस व घरपोच डबा सेवा.'
                : 'Authentic home-style taste and nutritious meals prepared in a clean, hygienic kitchen. Trusted mess & tiffin service for students and professionals.'}
            </p>

            <div className="pt-2 text-xs text-[#FFC94A] font-black tracking-wider font-marathi">
              {isMarathi ? '"स्वच्छ, ताजे आणि घरगुती जेवण..."' : '"Fresh, Hygienic & Homestyle Meals"'}
            </div>

            <div className="pt-2 flex flex-wrap gap-2">
              <a
                href="https://wa.me/919209184035?text=नमस्कार%20बारामती%20मेसवाला%2C%20मला%20डबा%20आणि%20मेस%20सेवेबद्दल%20माहिती%20हवी%20आहे."
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-xs text-emerald-200 hover:text-white bg-[#205D48] px-3 py-1.5 rounded-lg border border-[#FFC94A]/30 transition-colors font-marathi font-bold"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#FFC94A]" />
                <span>{isMarathi ? 'व्हॉट्सअ‍ॅप मेसेज' : 'WhatsApp Message'}</span>
              </a>

              <a
                href="https://www.instagram.com/baramaticha_dabewala_mh16"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-xs text-pink-300 hover:text-pink-200 bg-pink-950/60 px-3 py-1.5 rounded-lg border border-pink-800/60 transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" />
                <span>Instagram</span>
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-sm font-bold text-[#ffc933] uppercase tracking-wider mb-4 font-marathi">महत्त्वाच्या लिंक्स</h3>
            <ul className="space-y-2.5 text-sm font-marathi">
              <li><Link to="/" className="text-stone-300 hover:text-[#ffc933] transition-colors">मुख्यपृष्ठ</Link></li>
              <li><Link to="/about" className="text-stone-300 hover:text-[#ffc933] transition-colors">आमच्याबद्दल (About Us)</Link></li>
              <li><a href="/#menu" className="text-stone-300 hover:text-[#ffc933] transition-colors">आमचा मेनू (Our Menu)</a></li>
              <li><a href="/#plans" className="text-stone-300 hover:text-[#ffc933] transition-colors">सभासद योजना (Plans)</a></li>
              <li><a href="/#contact" className="text-stone-300 hover:text-[#ffc933] transition-colors">संपर्क व पत्ता (Contact)</a></li>
              <li><Link to="/login" className="text-stone-300 hover:text-[#ffc933] transition-colors">ग्राहक लॉगिन (Customer Portal)</Link></li>
              <li><Link to="/download" className="text-stone-300 hover:text-[#ffc933] transition-colors">ॲप इन्स्टॉल करा (Install App)</Link></li>
              <li><Link to="/privacy-policy" className="text-stone-300 hover:text-[#ffc933] transition-colors">गोपनीयता धोरण (Privacy Policy)</Link></li>
              <li><Link to="/terms" className="text-stone-300 hover:text-[#ffc933] transition-colors">सेवा अटी (Terms &amp; Conditions)</Link></li>
            </ul>
          </div>

          {/* Meal Timings */}
          <div>
            <h3 className="text-sm font-bold text-[#ffc933] uppercase tracking-wider mb-4 font-marathi">जेवणाची वेळ</h3>
            <ul className="space-y-3 text-sm font-marathi">
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#ffc933] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-stone-200">सकाळचा नाश्ता</div>
                  <div className="text-xs text-stone-400">07:30 AM – 10:00 AM</div>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#ffc933] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-stone-200">दुपारचे जेवण (Lunch)</div>
                  <div className="text-xs text-stone-400">12:00 PM – 03:00 PM</div>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#ffc933] shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-stone-200">रात्रीचे जेवण (Dinner)</div>
                  <div className="text-xs text-stone-400">07:30 PM – 10:30 PM</div>
                </div>
              </li>
            </ul>
          </div>

          {/* Contact Details */}
          <div>
            <h3 className="text-sm font-bold text-[#ffc933] uppercase tracking-wider mb-4 font-marathi">पत्ता व संपर्क</h3>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-[#ffc933] shrink-0 mt-0.5" />
                <span className="text-xs text-stone-300 font-marathi leading-relaxed">
                  श्रीराम चौक, पाईपलाईन रोड, अहिल्यानगर / बारामती, महाराष्ट्र
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-[#ffc933] shrink-0" />
                <a href="tel:+919209184035" className="text-xs text-stone-300 hover:text-[#ffc933]">
                  +91 92091 84035
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-[#ffc933] shrink-0" />
                <a href="mailto:contact@baramatimesswala.com" className="text-xs text-stone-300 hover:text-[#ffc933]">
                  contact@baramatimesswala.com
                </a>
              </li>
            </ul>
          </div>

        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-8 border-t border-[#205D48] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#FAF6ED]/80">
          <p className="font-marathi">
            © {new Date().getFullYear()} {isMarathi ? 'बारामती मेसवाला • MessMate. सर्व हक्क राखीव.' : 'Baramati Messwala • MessMate. All rights reserved.'}
          </p>
          <p className="text-[11px] text-[#FAF6ED]/90 font-marathi">
            {isMarathi ? 'MessMate • बारामती मेस व्यवस्थापन प्रणाली' : 'MessMate • Smart Mess Management System'}
          </p>
        </div>
      </div>
    </footer>
  );
};
