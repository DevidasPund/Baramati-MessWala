import React from 'react';
import { Link } from 'react-router-dom';
import { Utensils, MapPin, Phone, Mail, Clock, Heart, Instagram } from 'lucide-react';

export const Footer = () => {
  return (
    <footer className="bg-slate-900 text-slate-300 pt-16 pb-12 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
          {/* Brand Info */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-signboard-red flex flex-col items-center justify-center text-white border border-signboard-yellow/40 shadow-md shadow-red-900/30">
                <span className="text-[9px] font-black tracking-tight text-signboard-yellow leading-none">शाखा १९</span>
                <Utensils className="w-4 h-4 text-white mt-0.5" />
              </div>
              <span className="text-xl font-black text-white tracking-tight font-marathi">बारामतीचा डबेवाला</span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed font-marathi">
              घरासारखी अस्सल आणि रुचकर चव, शुद्ध व स्वच्छ वातावरणात बनवलेले पौष्टिक जेवण. विद्यार्थी आणि नोकरदारांसाठी दर्जेदार मेस व घरपोच टिफिन सेवा.
            </p>
            <div className="pt-2 text-xs text-signboard-yellow font-black tracking-wider font-marathi">
              "मोजकेच पण, चांगलं जेवण..."
            </div>
            <div className="pt-1">
              <a
                href="https://www.instagram.com/baramaticha_dabewala_mh16"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 text-xs text-pink-400 hover:text-pink-300 bg-pink-950/40 px-3 py-1.5 rounded-lg border border-pink-800/50 transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" />
                <span>@baramaticha_dabewala_mh16</span>
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4 font-marathi">महत्त्वाच्या लिंक्स</h3>
            <ul className="space-y-2.5 text-sm font-marathi">
              <li><Link to="/" className="hover:text-signboard-yellow transition-colors">मुख्यपृष्ठ</Link></li>
              <li><Link to="/about" className="hover:text-signboard-yellow transition-colors">आमच्याबद्दल</Link></li>
              <li><Link to="/menu" className="hover:text-signboard-yellow transition-colors">आजचा मेनू</Link></li>
              <li><Link to="/plans" className="hover:text-signboard-yellow transition-colors">मेस व डबा प्लॅन्स</Link></li>
              <li><Link to="/contact" className="hover:text-signboard-yellow transition-colors">संपर्क व पत्ता</Link></li>
              <li><Link to="/login" className="hover:text-signboard-yellow transition-colors">ग्राहक व ॲडमिन लॉगिन</Link></li>
            </ul>
          </div>

          {/* Meal Timings */}
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4 font-marathi">जेवणाची वेळ</h3>
            <ul className="space-y-3 text-sm font-marathi">
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-signboard-yellow shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-200">सकाळचा नाश्ता</div>
                  <div className="text-xs text-slate-400">07:30 AM – 10:00 AM</div>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-signboard-yellow shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-200">दुपारचे जेवण (Lunch)</div>
                  <div className="text-xs text-slate-400">12:00 PM – 03:00 PM</div>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-signboard-yellow shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold text-slate-200">रात्रीचे जेवण (Dinner)</div>
                  <div className="text-xs text-slate-400">07:30 PM – 10:30 PM</div>
                </div>
              </li>
            </ul>
          </div>

          {/* Contact Details */}
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4 font-marathi">पत्ता व संपर्क</h3>
            <ul className="space-y-3 text-sm">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-signboard-yellow shrink-0 mt-0.5" />
                <span className="text-xs text-slate-300 font-marathi">
                  शाखा नं. १९, श्रीराम चौक, पाईपलाईन रोड, अहिल्यानगर / बारामती, महाराष्ट्र
                </span>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-signboard-yellow shrink-0" />
                <a href="tel:+919209184035" className="text-xs text-slate-300 hover:text-signboard-yellow">
                  +91 92091 84035
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail className="w-4 h-4 text-signboard-yellow shrink-0" />
                <a href="mailto:contact@baramatimesswala.com" className="text-xs text-slate-300 hover:text-signboard-yellow">
                  contact@baramatimesswala.com
                </a>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-8 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-500 gap-4">
          <p className="font-marathi">© {new Date().getFullYear()} बारामतीचा डबेवाला (शाखा नं. १९). सर्व हक्क सुरक्षित.</p>
          <div className="flex items-center gap-1.5 text-slate-400 font-marathi">
            <span>प्लॅटफॉर्म डिझाईन व विकसित केले</span>
            <Heart className="w-3.5 h-3.5 text-red-500 fill-red-500 inline" />
            <span className="font-semibold text-signboard-yellow">देविदास पुंड</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
