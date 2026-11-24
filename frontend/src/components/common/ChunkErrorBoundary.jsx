import React, { Component } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export class ChunkErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ChunkErrorBoundary caught error]:', error, errorInfo);

    const errorMessage = error?.message || '';
    const isChunkError =
      errorMessage.includes('Failed to fetch dynamically imported module') ||
      errorMessage.includes('Importing a module script failed') ||
      errorMessage.includes('Loading chunk') ||
      errorMessage.includes('NetworkError when attempting to fetch resource');

    // Auto-reload once if a new deployment changed chunk hashes
    if (isChunkError) {
      const reloadKey = 'messmate_chunk_reload_attempted';
      const hasReloaded = sessionStorage.getItem(reloadKey);
      if (!hasReloaded) {
        sessionStorage.setItem(reloadKey, 'true');
        window.location.reload();
      }
    }
  }

  handleManualReload = () => {
    sessionStorage.removeItem('messmate_chunk_reload_attempted');
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-6 text-center space-y-4 font-sans">
          <div className="w-14 h-14 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h2 className="text-lg font-bold text-slate-900">ॲपचे नवीन व्हर्जन उपलब्ध आहे</h2>
            <p className="text-xs text-slate-500 leading-relaxed font-medium">
              सिस्टीम अपडेट झाली आहे. अखंड सेवेसाठी कृपया खालील बटणावर क्लिक करून ॲप रीफ्रेश करा.
            </p>
          </div>
          <button
            onClick={this.handleManualReload}
            className="px-5 py-2.5 bg-[#d6112b] hover:bg-[#b50e24] text-white text-xs font-bold rounded-xl shadow-xs transition-colors flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            <span>ॲप रीफ्रेश करा</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
