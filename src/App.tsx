/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Bike, 
  Car, 
  History, 
  Plus, 
  CheckCircle2, 
  ChevronRight, 
  Wrench, 
  AlertCircle,
  Calendar,
  Settings,
  Trash2,
  Info,
  X,
  Download,
  FileText
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PDFDocument } from 'pdf-lib';

// --- Types ---

interface ServiceEntry {
  id: string;
  date: string;
  mileage: number;
  roundedMileage: number;
  tasks: string[];
  notes?: string;
  attachments?: string[]; // Base64 data URLs
}

interface Vehicle {
  id: string;
  type: 'bike' | 'car';
  name: string;
  model: string;
  year: string;
  currentMileage: number;
  history: ServiceEntry[];
  tasks: TaskConfig[];
}

// --- Utils ---

const generateUUID = () => {
  try {
    return crypto.randomUUID();
  } catch (e) {
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
  }
};

const getServiceAnchor = (m: number): number => {
  const milesInK = Math.floor(m / 1000) * 1000;
  const rem = m % 1000;
  if (rem <= 200) return milesInK;
  if (rem <= 700) return milesInK + 500;
  return milesInK + 1000;
};

const formatDate = (dateStr: string) => {
  return new Date(dateStr).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
};

// --- Constants ---

interface TaskConfig {
  id: string;
  label: string;
  interval: number;
  hint?: string;
}

const HONDA_TASKS: TaskConfig[] = [
  { id: 'honda_oil', label: 'Ölwechsel', interval: 5000 },
  { id: 'honda_strainer', label: 'Öl-Sieb wechseln', interval: 10000 },
  { id: 'honda_air', label: 'Luftfilter wechseln', interval: 5000 },
  { id: 'honda_spark', label: 'Zündkerze wechseln', interval: 10000 }
];

const BMW_TASKS: TaskConfig[] = [
  { id: 'bmw_oil', label: 'Motorölwechsel', interval: 10000 },
  { id: 'bmw_oil_filter', label: 'Ölfilter wechseln', interval: 10000 },
  { id: 'bmw_air', label: 'Luftfilter wechseln', interval: 10000, hint: 'Sichtprüfung beim Ölwechsel' },
  { id: 'bmw_cabin', label: 'Innenraumfilter wechseln', interval: 20000 }
];

const GENERIC_TASKS: TaskConfig[] = [
  { id: 'gen_oil', label: 'Ölwechsel', interval: 10000 },
  { id: 'gen_filter', label: 'Filterwechsel', interval: 10000 }
];

// --- Components ---

export default function App() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    fetchVehicles();
  }, []);

  const fetchVehicles = async () => {
    try {
      const res = await fetch('/api/vehicles');
      const data = await res.json();
      setVehicles(data);
    } catch (err) {
      console.error("Failed to fetch vehicles", err);
    } finally {
      setIsLoading(false);
    }
  };

  const [activeVehicleId, setActiveVehicleId] = useState<string | null>(null);
  const [currentView, setCurrentView] = useState<'dashboard' | 'details'>('dashboard');
  const [isAddingService, setIsAddingService] = useState(false);
  const [isAddingVehicle, setIsAddingVehicle] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmVehicleDeleteId, setConfirmVehicleDeleteId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportStartDate, setExportStartDate] = useState('');
  const [exportEndDate, setExportEndDate] = useState('');

  // Vehicle Form State
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vName, setVName] = useState('');
  const [vModel, setVModel] = useState('');
  const [vYear, setVYear] = useState('');
  const [vMileage, setVMileage] = useState('');
  const [vType, setVType] = useState<'bike' | 'car'>('car');
  const [vTasks, setVTasks] = useState<TaskConfig[]>(() => [{ id: generateUUID(), label: 'Ölwechsel', interval: 10000 }]);

  const resetVForm = () => {
    setVName('');
    setVModel('');
    setVYear('');
    setVMileage('');
    setVType('car');
    setVTasks([{ id: generateUUID(), label: 'Ölwechsel', interval: 10000 }]);
    setEditingVehicleId(null);
  };

  // Service Form State
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [formMileage, setFormMileage] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [selectedTasks, setSelectedTasks] = useState<string[]>([]);
  const [formNotes, setFormNotes] = useState('');
  const [customTask, setCustomTask] = useState('');
  const [formAttachments, setFormAttachments] = useState<string[]>([]);

  useEffect(() => {
    localStorage.setItem('scheckheft_data', JSON.stringify(vehicles));
  }, [vehicles]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#0F1115] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-blue-500/20 border-t-blue-500 rounded-full animate-spin"></div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Service Desk lädt...</p>
        </div>
      </div>
    );
  }

  const activeVehicle = vehicles.find(v => v.id === activeVehicleId);

  const handleAddVehicle = async () => {
    if (!vName || !vModel || !vMileage || vTasks.length === 0) return;
    
    const mileageNum = parseInt(vMileage) || 0;
    
    const vData = {
      name: vName,
      model: vModel,
      year: vYear || 'N/A',
      currentMileage: mileageNum,
      type: vType,
      tasks: vTasks
    };

    if (editingVehicleId) {
      await fetch(`/api/vehicles/${editingVehicleId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(vData)
      });
    } else {
      const newV: Vehicle = {
        id: generateUUID(),
        ...vData,
        history: []
      };
      
      await fetch('/api/vehicles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newV)
      });
    }
    
    await fetchVehicles();
    setIsAddingVehicle(false);
    resetVForm();
  };

  const startEditVehicle = (v: Vehicle) => {
    setEditingVehicleId(v.id);
    setVName(v.name);
    setVModel(v.model);
    setVYear(v.year);
    setVMileage(v.currentMileage.toString());
    setVType(v.type);
    // Safety check for tasks
    setVTasks(Array.isArray(v.tasks) ? [...v.tasks] : [{ id: generateUUID(), label: 'Ölwechsel', interval: 10000 }]);
    setIsAddingVehicle(true);
  };

  const deleteVehicle = async (id: string) => {
    await fetch(`/api/vehicles/${id}`, { method: 'DELETE' });
    fetchVehicles();
    if (activeVehicleId === id) {
      setActiveVehicleId(null);
      setCurrentView('dashboard');
    }
    setConfirmVehicleDeleteId(null);
  };

  const handleAddService = async () => {
    if (!formMileage || selectedTasks.length === 0 || !activeVehicle) return;

    const mileageNum = parseInt(formMileage);
    
    if (editingServiceId) {
      await fetch(`/api/history/${editingServiceId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: formDate,
          mileage: mileageNum,
          roundedMileage: getServiceAnchor(mileageNum),
          tasks: selectedTasks,
          notes: formNotes,
          attachments: formAttachments
        })
      });
    } else {
      const newEntry = {
        id: generateUUID(),
        vehicleId: activeVehicleId,
        date: formDate,
        mileage: mileageNum,
        roundedMileage: getServiceAnchor(mileageNum),
        tasks: selectedTasks,
        notes: formNotes,
        attachments: formAttachments
      };

      await fetch('/api/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newEntry)
      });
    }

    // Update current mileage if new service is higher
    if (mileageNum > activeVehicle.currentMileage) {
      await fetch(`/api/vehicles/${activeVehicleId}/mileage`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentMileage: mileageNum })
      });
    }

    fetchVehicles();
    setIsAddingService(false);
    resetSForm();
  };

  const resetSForm = () => {
    setFormMileage('');
    setFormDate(new Date().toISOString().split('T')[0]);
    setSelectedTasks([]);
    setFormNotes('');
    setFormAttachments([]);
    setEditingServiceId(null);
  };

  const startEditService = (entry: ServiceEntry) => {
    setEditingServiceId(entry.id);
    setFormMileage(entry.mileage.toString());
    setFormDate(entry.date);
    setSelectedTasks([...entry.tasks]);
    setFormNotes(entry.notes || '');
    setFormAttachments([...(entry.attachments || [])]);
    setIsAddingService(true);
  };

  const deleteEntry = async (id: string) => {
    await fetch(`/api/history/${id}`, { method: 'DELETE' });
    fetchVehicles();
    setConfirmDeleteId(null);
  };

  const updateCurrentMileage = async (m: number) => {
    if (!activeVehicleId) return;
    await fetch(`/api/vehicles/${activeVehicleId}/mileage`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentMileage: m })
    });
    fetchVehicles();
  };

  const handleExportPDF = async (vehicle: Vehicle, start: string, end: string) => {
    const mainDoc = new jsPDF();
    const history = (vehicle.history || []).filter(entry => {
      const date = entry.date;
      if (start && date < start) return false;
      if (end && date > end) return false;
      return true;
    }).sort((a, b) => b.mileage - a.mileage);

    // Header
    mainDoc.setFontSize(22);
    mainDoc.setTextColor(30, 41, 59); // Slate 800
    mainDoc.text('Digitales Scheckheft', 14, 20);
    
    mainDoc.setFontSize(14);
    mainDoc.setTextColor(71, 85, 105); // Slate 600
    mainDoc.text(`${vehicle.name} - Service Historie`, 14, 30);
    
    mainDoc.setFontSize(9);
    mainDoc.setTextColor(100);
    mainDoc.text(`Modell: ${vehicle.model} | Jahr: ${vehicle.year}`, 14, 36);
    mainDoc.text(`Aktueller Stand: ${vehicle.currentMileage.toLocaleString()} km`, 14, 40);

    if (start || end) {
      mainDoc.text(`Filter: ${start ? formatDate(start) : 'Anfang'} bis ${end ? formatDate(end) : 'Heute'}`, 14, 46);
    }

    const tableData = history.map(entry => [
      formatDate(entry.date),
      entry.tasks.join('\n'),
      `${entry.mileage.toLocaleString()} km`,
      entry.notes || '-'
    ]);

    autoTable(mainDoc, {
      startY: 52,
      head: [['Datum', 'Arbeiten', 'Stand (km)', 'Notizen / Details']],
      body: tableData,
      theme: 'striped',
      headStyles: { 
        fillColor: [37, 99, 235], // Blue 600
        textColor: [255, 255, 255], 
        fontStyle: 'bold',
        fontSize: 10
      },
      styles: { 
        fontSize: 9, 
        cellPadding: 4, 
        valign: 'middle',
        overflow: 'linebreak'
      },
      columnStyles: {
        0: { cellWidth: 25 },
        1: { cellWidth: 50 },
        2: { cellWidth: 25 },
        3: { cellWidth: 'auto' }
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252] // Slate 50
      }
    });

    // Attachments Image Embedding
    let currentY = (mainDoc as any).lastAutoTable.finalY + 15;
    const entriesWithImages = history.filter(e => e.attachments && e.attachments.length > 0);
    
    if (entriesWithImages.length > 0) {
      if (currentY > 260) {
        mainDoc.addPage();
        currentY = 20;
      }
      
      mainDoc.setFontSize(16);
      mainDoc.setTextColor(37, 99, 235);
      mainDoc.text('Anlagen & Dokumentation', 14, currentY);
      currentY += 12;

      for (const entry of entriesWithImages) {
        if (currentY > 250) {
          mainDoc.addPage();
          currentY = 20;
        }

        mainDoc.setFontSize(11);
        mainDoc.setTextColor(51, 65, 85);
        mainDoc.text(`Belege zum Service am ${formatDate(entry.date)} (${entry.mileage.toLocaleString()} km)`, 14, currentY);
        currentY += 10;

        if (entry.attachments) {
          for (const dataUrl of entry.attachments) {
            try {
              const mimeMatch = dataUrl.match(/data:([^;]+);/);
              if (!mimeMatch) continue;
              const mimeType = mimeMatch[1].toLowerCase();
              const isPdf = mimeType.includes('pdf') || dataUrl.includes('JVBERi0');
              
              if (mimeType.startsWith('image/')) {
                const props = mainDoc.getImageProperties(dataUrl);
                const ratio = props.width / props.height;
                const maxWidth = 130;
                let finalWidth = maxWidth;
                let finalHeight = maxWidth / ratio;

                if (currentY + finalHeight > 270) {
                  mainDoc.addPage();
                  currentY = 20;
                }

                mainDoc.addImage(dataUrl, props.fileType, 14, currentY, finalWidth, finalHeight, undefined, 'FAST');
                currentY += finalHeight + 15;
              } else if (isPdf) {
                if (currentY > 270) {
                  mainDoc.addPage();
                  currentY = 20;
                }
                mainDoc.setFontSize(9);
                mainDoc.setTextColor(100, 116, 139);
                mainDoc.text(`[PDF] Vollständiges Dokument wird am Ende angehängt.`, 14, currentY);
                currentY += 8;
              }
            } catch (e) {
              console.error("PDF Export Item Error:", e);
              mainDoc.setFontSize(8);
              mainDoc.setTextColor(239, 68, 68);
              mainDoc.text(`[Fehler] Beleg konnte nicht verarbeitet werden.`, 14, currentY);
              currentY += 6;
            }
          }
        }
        currentY += 5;
      }
    }

    // Footer
    const pageCount = (mainDoc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      mainDoc.setPage(i);
      mainDoc.setFontSize(8);
      mainDoc.setTextColor(150);
      mainDoc.text(`Seite ${i} von ${pageCount} | Generiert am ${new Date().toLocaleDateString('de-DE')}`, 14, 285);
    }

    // PDF Merging
    try {
      const mainPdfBytes = mainDoc.output('arraybuffer');
      const finalPdf = await PDFDocument.create();
      
      const sourceMainPdf = await PDFDocument.load(mainPdfBytes);
      const copiedMainPages = await finalPdf.copyPages(sourceMainPdf, sourceMainPdf.getPageIndices());
      copiedMainPages.forEach((page) => finalPdf.addPage(page));

      // Append PDF Attachments
      for (const entry of history) {
        if (entry.attachments && entry.attachments.length > 0) {
          for (const dataUrl of entry.attachments) {
            // Very robust check for PDF (mime type or magic bytes)
            const isPdf = dataUrl.toLowerCase().includes('pdf') || dataUrl.includes('JVBERi0');
            
            if (isPdf) {
              try {
                const response = await fetch(dataUrl);
                const pdfBytes = await response.arrayBuffer();
                const attachedPdf = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
                
                // Add a separator page
                const separatorPage = finalPdf.addPage();
                const { width: pageWidth, height: pageHeight } = separatorPage.getSize();
                
                separatorPage.drawText(`ANHANG: Beleg vom ${formatDate(entry.date)}`, {
                  x: 50,
                  y: pageHeight - 50,
                  size: 14,
                });
                separatorPage.drawText(`Service KM-Stand: ${entry.mileage.toLocaleString()} km`, {
                  x: 50,
                  y: pageHeight - 70,
                  size: 10,
                });

                const attachedPages = await finalPdf.copyPages(attachedPdf, attachedPdf.getPageIndices());
                attachedPages.forEach((page) => finalPdf.addPage(page));
              } catch (pdfErr) {
                console.error("Error merging PDF attachment:", pdfErr);
                // We continue with other attachments even if one fails
              }
            }
          }
        }
      }

      const finalPdfBytes = await finalPdf.save();
      const blob = new Blob([finalPdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Service_Historie_${vehicle.name.replace(/\s+/g, '_')}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (mergeErr) {
      console.error("Critical Merge Error, falling back to basic PDF:", mergeErr);
      mainDoc.save(`Service_Historie_${vehicle.name.replace(/\s+/g, '_')}_basic.pdf`);
    }
  };

  // Calculate Next Services Based on History
  const getNextDue = (v: Vehicle, taskLabel: string, interval: number) => {
    const searchLabel = taskLabel.toLowerCase().trim();
    const sortedHistory = [...(v.history || [])].sort((a, b) => b.mileage - a.mileage);
    const lastEntry = sortedHistory.find(e => 
      e.tasks.some(t => t.toLowerCase().trim() === searchLabel)
    );
    const anchor = lastEntry ? lastEntry.roundedMileage : 0;
    return anchor + interval;
  };

  const getUpcomingServices = (v: Vehicle) => {
    if (!v.tasks || !Array.isArray(v.tasks)) return [];
    return v.tasks
      .map(task => ({
        label: task.label,
        km: getNextDue(v, task.label, task.interval)
      }))
      .sort((a, b) => a.km - b.km);
  };

  const nextServices = activeVehicle ? getUpcomingServices(activeVehicle) : [];

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > 2 * 1024 * 1024) {
        alert(`Datei ${file.name} ist zu groß (max 2MB)`);
        continue;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormAttachments(prev => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    }
  };

  const tasksPool = activeVehicle?.tasks ? activeVehicle.tasks : [];

  return (
    <div className="min-h-screen bg-[#0B0D0F] text-slate-200 font-sans selection:bg-blue-500 selection:text-white">
      {/* Header / Nav */}
      <nav className="fixed top-0 left-0 right-0 h-16 bg-[#0B0D0F]/80 backdrop-blur-md border-b border-white/10 z-40 px-6 flex items-center justify-between">
        <div className="flex flex-col cursor-pointer" onClick={() => setCurrentView('dashboard')}>
          <h1 className="text-xl font-normal tracking-tight text-white leading-none">
            SubBoss <span className="font-semibold text-blue-500">Service Desk</span>
          </h1>
          <p className="text-[10px] text-slate-500 uppercase tracking-widest mt-1">Digitales Scheckheft</p>
        </div>
        
        {currentView === 'details' ? (
          <button 
            onClick={() => setCurrentView('dashboard')}
            className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-white transition-all group"
          >
            <Settings className="w-3 h-3 group-hover:rotate-45 transition-transform" />
            Garage
          </button>
        ) : (
          <button 
            onClick={() => setIsAddingVehicle(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded-xl text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 shadow-lg shadow-blue-600/20 hover:bg-blue-500 transition-all font-black"
          >
            <Plus className="w-3 h-3" /> Fahrzeug
          </button>
        )}
      </nav>

      <main className="pt-24 pb-32 px-6 max-w-4xl mx-auto">
        <AnimatePresence mode="wait">
          {currentView === 'dashboard' ? (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-12"
            >
              <div className="flex flex-col gap-2">
                <h2 className="text-4xl font-bold text-white uppercase tracking-tighter leading-none">Deine Garage</h2>
                <p className="text-xs text-slate-500 uppercase tracking-widest">Verwalte deine Fahrzeuge und Service-Stände</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {vehicles.map(v => {
                  const upcoming = getUpcomingServices(v)[0];
                  const diff = upcoming ? upcoming.km - v.currentMileage : null;
                  const isOverdue = diff !== null && diff <= 0;

                  return (
                    <div 
                      key={v.id}
                      className="group bg-[#14171C] border border-white/5 rounded-3xl p-8 hover:border-blue-500/30 transition-all flex flex-col justify-between cursor-pointer relative overflow-hidden"
                      onClick={() => {
                        setActiveVehicleId(v.id);
                        setCurrentView('details');
                      }}
                    >
                      <div className="absolute -top-4 -right-4 opacity-[0.03] group-hover:opacity-[0.07] transition-opacity">
                        {v.type === 'bike' ? <Bike size={160} /> : <Car size={160} />}
                      </div>

                      <div className="relative z-10">
                        <div className="flex justify-between items-start mb-6">
                          <div className={`w-10 h-10 rounded-2xl flex items-center justify-center ${v.type === 'bike' ? 'bg-red-500/10 text-red-500' : 'bg-blue-500/10 text-blue-500'}`}>
                            {v.type === 'bike' ? <Bike size={20} /> : <Car size={20} />}
                          </div>
                          <div className="flex items-center gap-1">
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                startEditVehicle(v);
                              }}
                              className="p-2 text-slate-700 hover:text-blue-500 transition-colors"
                            >
                              <Settings size={16} />
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmVehicleDeleteId(v.id);
                              }}
                              className="p-2 text-slate-700 hover:text-red-500 transition-colors"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>

                        <h3 className="text-2xl font-bold text-white tracking-tight mb-1">{v.name}</h3>
                        <p className="text-[10px] text-slate-500 uppercase tracking-widest font-mono mb-8">
                          {v.model} • {v.year}
                        </p>

                        <div className="grid grid-cols-2 gap-4 mb-8">
                          <div>
                            <span className="block text-[8px] uppercase tracking-widest text-slate-600 mb-1">Kilometerstand</span>
                            <span className="text-xl font-mono text-white font-bold">{v.currentMileage.toLocaleString()} <span className="text-[10px] font-normal text-slate-600">KM</span></span>
                          </div>
                          <div>
                            <span className="block text-[8px] uppercase tracking-widest text-slate-600 mb-1">Letzter Service</span>
                            <span className="text-xl font-mono text-white font-bold">
                              {v.history[0] ? v.history[0].mileage.toLocaleString() : 'N/A'} <span className="text-[10px] font-normal text-slate-600">KM</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className={`mt-auto p-4 rounded-2xl flex items-center justify-between border ${
                        isOverdue ? 'bg-red-500/10 border-red-500/30' : 'bg-white/5 border-white/5'
                      }`}>
                        <div className="flex flex-col">
                          <span className="text-[8px] font-bold uppercase tracking-widest text-slate-500">Nächster Halt</span>
                          <span className="text-xs font-bold text-white">{upcoming ? upcoming.label : 'Keine Planung'}</span>
                        </div>
                        <div className="text-right">
                          <span className={`text-[10px] font-mono font-bold ${isOverdue ? 'text-red-500' : 'text-slate-400'}`}>
                            {diff !== null ? (isOverdue ? 'FÄLLIG' : `${diff.toLocaleString()} KM`) : '-'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Add Card Dummy */}
                <button 
                  onClick={() => setIsAddingVehicle(true)}
                  className="bg-transparent border-2 border-dashed border-white/5 rounded-3xl p-8 flex flex-col items-center justify-center gap-4 hover:border-white/10 hover:bg-white/5 transition-all text-slate-600 hover:text-slate-400"
                >
                  <div className="w-12 h-12 rounded-full border border-dashed border-current flex items-center justify-center">
                    <Plus size={24} />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-[0.2em]">Fahrzeug hinzufügen</span>
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div 
              key="details"
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
            >
              {activeVehicle && (
                <>
                  {/* Vehicle Info */}
                  <div className="mb-10 flex justify-between items-end">
                    <div>
                      <h2 className="text-4xl font-bold text-white uppercase tracking-tighter leading-none mb-2">
                        {activeVehicle.name}
                      </h2>
                      <p className={`text-xs font-mono tracking-widest uppercase ${activeVehicle.type === 'bike' ? 'text-red-500' : 'text-blue-500'}`}>
                        {activeVehicle.model} • BJ {activeVehicle.year}
                      </p>
                    </div>
                    <div className="text-right flex flex-col items-end">
                       <p className="text-[10px] text-slate-500 uppercase tracking-widest mb-1">Status</p>
                       <span className="text-[10px] font-bold bg-white/5 py-1 px-3 rounded-full border border-white/5 text-slate-300 tracking-widest font-mono">AKTIV</span>
                    </div>
                  </div>

                  {/* Current Mileage Card */}
                  <div className="bg-[#14171C] border border-white/5 rounded-2xl p-8 mb-8 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:opacity-10 transition-opacity">
                      {activeVehicle.type === 'bike' ? <Bike size={120} /> : <Car size={120} />}
                    </div>
                    
                    <div className="flex justify-between items-end mb-6 relative z-10">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500 block mb-2">Aktueller Stand (IST)</span>
                        <div className="flex items-baseline gap-3">
                          <span className="text-6xl font-mono tracking-tighter text-white tabular-nums leading-none font-bold">
                            {activeVehicle.currentMileage.toLocaleString()}
                          </span>
                          <span className="text-xl font-normal text-slate-500 uppercase tracking-widest">km</span>
                        </div>
                      </div>
                      <div className="bg-white/5 rounded-xl border border-white/5 p-4 text-right">
                        <span className="block text-[10px] text-slate-500 uppercase tracking-widest mb-1 leading-none">Ankerpunkt</span>
                        <span className="text-2xl font-mono font-bold text-white tracking-tighter">
                          {getServiceAnchor(activeVehicle.currentMileage).toLocaleString()}
                          <span className="text-xs text-slate-500 ml-1 font-normal">KM</span>
                        </span>
                      </div>
                    </div>
                    
                    <div className="space-y-4 relative z-10">
                      <input 
                        type="number"
                        placeholder="Kilometerstand aktualisieren..."
                        className="w-full bg-white/5 border border-white/5 rounded-xl px-4 py-4 text-sm font-mono text-white placeholder:text-slate-600 focus:bg-white/10 focus:border-white/20 transition-all outline-none"
                        onBlur={(e) => {
                          const val = parseInt(e.target.value);
                          if (!isNaN(val)) updateCurrentMileage(val);
                          e.target.value = '';
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const val = parseInt((e.target as HTMLInputElement).value);
                            if (!isNaN(val)) updateCurrentMileage(val);
                            (e.target as HTMLInputElement).value = '';
                          }
                        }}
                      />
                    </div>
                  </div>

                  {/* Upcoming Services */}
                  <div className="mb-10">
                    <div className="flex items-center gap-2 mb-4">
                      <div className={`w-1.5 h-1.5 rounded-full ${activeVehicle.type === 'bike' ? 'bg-red-500' : 'bg-blue-500'}`} />
                      <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Geplanter Service</h2>
                    </div>
                    <div className="space-y-3">
                      {nextServices.map((service, i) => {
                        const diff = service.km - activeVehicle.currentMileage;
                        const isOverdue = diff <= 0;
                        return (
                          <div key={i} className={`flex items-center justify-between p-5 rounded-2xl border-l-4 ${
                            isOverdue 
                              ? 'bg-red-500/10 border-red-500' 
                              : (activeVehicle.type === 'bike' ? 'bg-white/5 border-red-500/50' : 'bg-white/5 border-blue-500/50')
                          }`}>
                            <div>
                              <p className="text-sm font-bold text-white tracking-tight">{service.label}</p>
                              <p className="text-[10px] uppercase text-slate-500 mt-1 font-mono font-bold">Soll: {service.km.toLocaleString()} km</p>
                            </div>
                            <div className="text-right">
                              <span className={`text-[10px] font-bold px-3 py-1.5 rounded-full tracking-widest border ${
                                isOverdue 
                                  ? 'bg-red-500 text-white border-transparent' 
                                  : 'bg-transparent border-white/10 text-slate-400'
                              }`}>
                                {isOverdue ? 'FÄLLIG' : `+${diff.toLocaleString()} KM`}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Service History */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <History className="w-4 h-4 text-slate-600" />
                        <h2 className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">Service Historie</h2>
                      </div>
                      <div className="flex items-center gap-2">
                        <button 
                          onClick={() => setIsExporting(true)}
                          className="text-[10px] font-bold bg-white/5 text-slate-400 px-4 py-2 rounded-xl hover:bg-white/10 transition-all flex items-center gap-2 uppercase tracking-widest border border-white/5"
                        >
                          <Download className="w-3 h-3" /> PDF Export
                        </button>
                        <button 
                          onClick={() => setIsAddingService(true)}
                          className="text-[10px] font-bold bg-white text-black px-4 py-2 rounded-xl hover:bg-slate-200 transition-all flex items-center gap-2 uppercase tracking-widest"
                        >
                          <Plus className="w-3 h-3" /> Loggen
                        </button>
                      </div>
                    </div>

                    {activeVehicle.history.length === 0 ? (
                      <div className="text-center py-16 border border-dashed border-white/5 rounded-3xl">
                        <p className="text-xs uppercase tracking-widest text-slate-600">Keine Einträge vorhanden</p>
                      </div>
                    ) : (
                      activeVehicle.history.map((entry) => (
                        <motion.div 
                          layout
                          key={entry.id}
                          className="group bg-[#14171C] border border-white/5 rounded-2xl p-6 hover:bg-[#1A1F26] transition-all relative overflow-hidden"
                        >
                          <div className="flex justify-between items-start mb-4 relative z-10">
                            <div className="flex items-center gap-4">
                              <div className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-slate-400 border border-white/5 font-mono text-xs">
                                {entry.tasks.length}x
                              </div>
                              <div>
                                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-1">
                                  <Calendar className="w-3 h-3" /> {formatDate(entry.date)}
                                </div>
                                <div className="flex items-baseline gap-2">
                                  <span className="text-2xl font-mono text-white tabular-nums tracking-tighter">
                                    {entry.mileage.toLocaleString()}
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-600 uppercase">km</span>
                                  <span className="text-[10px] font-mono text-slate-700 ml-2">
                                     (Anker {entry.roundedMileage.toLocaleString()})
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <button 
                                onClick={() => startEditService(entry)}
                                className="p-2 text-slate-700 hover:text-blue-500 transition-colors"
                              >
                                <Settings size={16} />
                              </button>
                              <button 
                                onClick={() => setConfirmDeleteId(entry.id)}
                                className="opacity-100 p-2 transition-opacity text-red-500/80 hover:text-red-500"
                              >
                                <Trash2 className="w-5 h-5" />
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-2 relative z-10">
                            {entry.tasks.map((task, i) => (
                              <span key={i} className="text-[10px] font-bold uppercase tracking-widest bg-white/5 border border-white/5 px-2.5 py-1 rounded-lg text-slate-400">
                                {task}
                              </span>
                            ))}
                          </div>

                          {entry.notes && (
                            <div className="mt-4 pt-4 border-t border-white/5 flex gap-3 items-start relative z-10">
                              <Info className="w-3 h-3 text-slate-700 mt-0.5 shrink-0" />
                              <p className="text-[11px] text-slate-500 leading-relaxed italic">{entry.notes}</p>
                            </div>
                          )}

                          {entry.attachments && entry.attachments.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-2 relative z-10">
                              {entry.attachments.map((att, i) => (
                                <button 
                                  key={i} 
                                  className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-[10px] font-bold uppercase tracking-widest text-slate-400 hover:text-white hover:bg-white/10 transition-all"
                                  onClick={() => window.open(att, '_blank')}
                                >
                                  Beleg {entry.attachments!.length > 1 ? i + 1 : ''}
                                </button>
                              ))}
                            </div>
                          )}
                        </motion.div>
                      ))
                    )}
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Global Footer */}
      <footer className="fixed bottom-0 left-0 right-0 p-6 flex justify-between items-center text-[9px] uppercase tracking-[0.2em] text-slate-700 bg-[#0B0D0F] pointer-events-none border-t border-white/5">
        <p>SubBoss Service Desk</p>
        <p>v2.0.0-PRO</p>
      </footer>

      {/* Add Service Modal */}
      <AnimatePresence>
        {isAddingService && activeVehicle && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setIsAddingService(false);
                resetSForm();
              }}
              className="absolute inset-0 bg-[#0B0D0F]/90 backdrop-blur-xl"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-lg bg-[#14171C] border border-white/10 rounded-[2rem] p-10 overflow-hidden shadow-2xl shadow-black/80 max-h-[90vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex justify-between items-center mb-10">
                <h2 className="text-3xl font-bold text-white tracking-tight">Service <span className="font-black text-blue-500 uppercase">{editingServiceId ? 'Edit' : 'Log'}</span></h2>
                <div className="text-right">
                  <span className="text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Fahrzeug</span>
                  <span className="text-xs text-white font-mono font-bold">{activeVehicle.name}</span>
                </div>
              </div>

              <div className="space-y-8">
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Datum</label>
                    <input 
                      type="date" 
                      value={formDate}
                      onChange={e => setFormDate(e.target.value)}
                      className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-sm text-white focus:bg-white/10 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">KM-Stand</label>
                    <input 
                      type="number" 
                      placeholder="33120"
                      value={formMileage}
                      onChange={e => setFormMileage(e.target.value)}
                      className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-sm font-mono text-white placeholder:text-slate-700 focus:bg-white/10 outline-none transition-all"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Arbeiten auswählen</label>
                  
                  {/* Custom task input */}
                  <div className="flex gap-2 mb-4">
                    <input 
                      type="text"
                      placeholder="Eigene Arbeit hinzufügen..."
                      value={customTask}
                      onChange={e => setCustomTask(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && customTask.trim()) {
                          e.preventDefault();
                          if (!selectedTasks.includes(customTask.trim())) {
                            setSelectedTasks(prev => [...prev, customTask.trim()]);
                          }
                          setCustomTask('');
                        }
                      }}
                      className="flex-1 bg-white/5 border border-white/5 rounded-xl px-4 py-3 text-xs text-white focus:bg-white/10 outline-none transition-all placeholder:text-slate-600"
                    />
                    <button 
                      onClick={() => {
                        if (customTask.trim()) {
                          if (!selectedTasks.includes(customTask.trim())) {
                            setSelectedTasks(prev => [...prev, customTask.trim()]);
                          }
                          setCustomTask('');
                        }
                      }}
                      className="bg-white/10 hover:bg-white/20 p-3 rounded-xl transition-all"
                    >
                      <Plus className="w-4 h-4 text-white" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-2 max-h-[250px] overflow-y-auto pr-2 custom-scrollbar">
                    {/* Predefined tasks */}
                    {tasksPool.map(task => (
                      <button
                        key={task.id}
                        onClick={() => {
                          setSelectedTasks(prev => 
                            prev.includes(task.label) 
                              ? prev.filter(t => t !== task.label)
                              : [...prev, task.label]
                          );
                        }}
                        className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between group ${
                          selectedTasks.includes(task.label) 
                            ? 'bg-blue-600/90 text-white border-transparent shadow-lg shadow-blue-600/20' 
                            : 'bg-white/5 border-white/5 hover:bg-white/10'
                        }`}
                      >
                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest">{task.label}</p>
                          {task.hint && (
                            <p className={`text-[10px] mt-1 italic font-semibold ${selectedTasks.includes(task.label) ? 'text-white/60' : 'text-blue-400'}`}>
                              {task.hint}
                            </p>
                          )}
                        </div>
                        <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
                          selectedTasks.includes(task.label) ? 'bg-white border-transparent text-blue-600' : 'border-white/10'
                        }`}>
                          {selectedTasks.includes(task.label) && <CheckCircle2 className="w-3 h-3" />}
                        </div>
                      </button>
                    ))}

                    {/* Custom selections that aren't in the pool */}
                    {selectedTasks.filter(label => !tasksPool.some(tp => tp.label === label)).map(label => (
                      <button
                        key={label}
                        onClick={() => {
                          setSelectedTasks(prev => prev.filter(t => t !== label));
                        }}
                        className="w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between bg-blue-600/90 text-white border-transparent shadow-lg shadow-blue-600/20"
                      >
                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest">{label}</p>
                          <p className="text-[10px] mt-1 text-white/60 font-semibold italic">Benutzerdefiniert</p>
                        </div>
                        <div className="w-5 h-5 rounded-full bg-white flex items-center justify-center text-blue-600">
                          <CheckCircle2 className="w-3 h-3" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Notizen</label>
                  <textarea 
                    placeholder="..."
                    value={formNotes}
                    onChange={e => setFormNotes(e.target.value)}
                    className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-sm text-slate-300 h-24 resize-none focus:bg-white/10 outline-none transition-all placeholder:text-slate-700 font-medium"
                  />
                </div>

                <div className="space-y-3">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Belege / Dokumente</label>
                  <div className="flex flex-wrap gap-3">
                    {formAttachments.map((att, i) => (
                      <div key={i} className="relative w-20 h-20 rounded-xl bg-white/5 border border-white/10 overflow-hidden group">
                        <img src={att} alt="Attachment" className="w-full h-full object-cover" />
                        <button 
                          onClick={() => setFormAttachments(prev => prev.filter((_, idx) => idx !== i))}
                          className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                        >
                          <Trash2 className="w-5 h-5 text-red-500" />
                        </button>
                      </div>
                    ))}
                    <label className="w-20 h-20 rounded-xl border-2 border-dashed border-white/10 hover:border-blue-500/50 flex flex-col items-center justify-center cursor-pointer transition-all hover:bg-white/5">
                      <Plus className="w-6 h-6 text-slate-500" />
                      <span className="text-[8px] uppercase tracking-tighter text-slate-600 mt-1">Upload</span>
                      <input type="file" className="hidden" multiple accept="image/*,.pdf" onChange={handleFileChange} />
                    </label>
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    onClick={() => {
                      setIsAddingService(false);
                      resetSForm();
                    }}
                    className="flex-1 px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest border border-white/10 text-slate-400 hover:bg-white/5 transition-all"
                  >
                    Abbrechen
                  </button>
                  <button 
                    onClick={handleAddService}
                    disabled={!formMileage || selectedTasks.length === 0}
                    className="flex-[2] bg-blue-600 text-white px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-[0.2em] shadow-xl shadow-blue-600/20 hover:bg-blue-500 active:scale-95 transition-all disabled:opacity-20"
                  >
                    {editingServiceId ? 'Änderungen speichern' : 'Eintrag speichern'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Custom Confirm Delete Modal */}
      {/* PDF Export Modal */}
      <AnimatePresence>
        {isExporting && activeVehicle && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsExporting(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-md bg-[#1A1F26] border border-white/10 rounded-3xl p-8 shadow-2xl overflow-hidden"
            >
              <button 
                onClick={() => setIsExporting(false)}
                className="absolute top-6 right-6 text-slate-500 hover:text-white transition-colors"
                aria-label="Schließen"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-3 mb-8">
                <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
                  <FileText className="w-5 h-5 text-blue-500" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white tracking-tight uppercase">PDF Export</h3>
                  <p className="text-[10px] text-slate-500 uppercase tracking-widest">Zeitraum festlegen oder komplett exportieren</p>
                </div>
              </div>

              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Von (Optional)</label>
                    <input 
                      type="date"
                      value={exportStartDate}
                      onChange={e => setExportStartDate(e.target.value)}
                      className="w-full bg-white/5 border border-white/5 rounded-2xl px-4 py-3 text-sm text-white focus:bg-white/10 outline-none transition-all"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Bis (Optional)</label>
                    <input 
                      type="date"
                      value={exportEndDate}
                      onChange={e => setExportEndDate(e.target.value)}
                      className="w-full bg-white/5 border border-white/5 rounded-2xl px-4 py-3 text-sm text-white focus:bg-white/10 outline-none transition-all"
                    />
                  </div>
                </div>

                <div className="p-4 bg-blue-500/5 rounded-2xl border border-blue-500/10 mb-2">
                  <div className="flex items-start gap-3">
                    <Info className="w-4 h-4 text-blue-500 mt-0.5 shrink-0" />
                    <p className="text-[10px] text-slate-400 leading-relaxed uppercase tracking-wider">
                      Hinweis: Ohne Datenauswahl wird die gesamte Historie des Fahrzeugs exportiert. Anhänge werden automatisch eingebettet.
                    </p>
                  </div>
                </div>

                <div className="flex gap-4">
                  <button 
                    onClick={() => {
                      setExportStartDate('');
                      setExportEndDate('');
                    }}
                    className="flex-1 px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest border border-white/5 text-slate-500 hover:bg-white/5 transition-all"
                  >
                    Reset
                  </button>
                  <button 
                    onClick={() => {
                      handleExportPDF(activeVehicle, exportStartDate, exportEndDate);
                      setIsExporting(false);
                    }}
                    className="flex-[2] bg-blue-600 text-white px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest shadow-xl shadow-blue-600/20 hover:bg-blue-500 transition-all flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" /> Exportieren
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {confirmDeleteId && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmDeleteId(null)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm bg-[#1A1F26] border border-red-500/20 rounded-3xl p-8 text-center"
            >
              <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <AlertCircle className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2 uppercase tracking-tight">Eintrag löschen?</h3>
              <p className="text-sm text-slate-400 mb-8 leading-relaxed">Diese Aktion kann nicht rückgängig gemacht werden. Möchtest du diesen Service-Eintrag wirklich entfernen?</p>
              <div className="flex gap-4">
                <button 
                  onClick={() => setConfirmDeleteId(null)}
                  className="flex-1 px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest border border-white/10 text-slate-400 hover:bg-white/5 transition-all"
                >
                  Abbrechen
                </button>
                <button 
                  onClick={() => deleteEntry(confirmDeleteId)}
                  className="flex-1 bg-red-600 text-white px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest shadow-xl shadow-red-600/20 hover:bg-red-500 transition-all font-black"
                >
                  Löschen
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Add/Edit Vehicle Modal */}
      <AnimatePresence>
        {isAddingVehicle && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setIsAddingVehicle(false);
                resetVForm();
              }}
              className="absolute inset-0 bg-[#0B0D0F]/90 backdrop-blur-xl"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-[#14171C] border border-white/10 rounded-[2rem] p-8 md:p-12 overflow-hidden shadow-2xl shadow-black/80 max-h-[90vh] overflow-y-auto custom-scrollbar"
            >
              <div className="flex justify-between items-center mb-10">
                <h2 className="text-3xl font-bold text-white tracking-tight">Garage <span className="font-black text-blue-500 uppercase">{editingVehicleId ? 'Bearbeiten' : 'Plus'}</span></h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                <div className="space-y-8">
                  <div className="grid grid-cols-2 gap-4">
                    <button 
                      onClick={() => setVType('bike')}
                      className={`p-6 rounded-2xl border flex flex-col items-center gap-3 transition-all ${vType === 'bike' ? 'bg-blue-600/10 border-blue-500 text-blue-500' : 'bg-white/5 border-white/5 text-slate-500 hover:bg-white/10'}`}
                    >
                      <Bike size={32} />
                      <span className="text-[10px] font-bold uppercase tracking-widest">Motorrad</span>
                    </button>
                    <button 
                      onClick={() => setVType('car')}
                      className={`p-6 rounded-2xl border flex flex-col items-center gap-3 transition-all ${vType === 'car' ? 'bg-blue-600/10 border-blue-500 text-blue-500' : 'bg-white/5 border-white/5 text-slate-500 hover:bg-white/10'}`}
                    >
                      <Car size={32} />
                      <span className="text-[10px] font-bold uppercase tracking-widest">Auto</span>
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Name / Modell</label>
                      <input 
                        type="text" 
                        placeholder="z.B. Honda CBR125R"
                        value={vName}
                        onChange={e => setVName(e.target.value)}
                        className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-sm text-white focus:bg-white/10 outline-none transition-all placeholder:text-slate-700 font-bold"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Variante</label>
                        <input 
                          type="text" 
                          placeholder="JC34"
                          value={vModel}
                          onChange={e => setVModel(e.target.value)}
                          className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-sm text-white focus:bg-white/10 outline-none transition-all placeholder:text-slate-700 font-bold"
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Baujahr</label>
                        <input 
                          type="text" 
                          placeholder="2006"
                          value={vYear}
                          onChange={e => setVYear(e.target.value)}
                          className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-sm text-white focus:bg-white/10 outline-none transition-all placeholder:text-slate-700 font-bold"
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Aktueller KM-Stand</label>
                      <input 
                        type="number" 
                        placeholder="32000"
                        value={vMileage}
                        onChange={e => setVMileage(e.target.value)}
                        className="w-full bg-white/5 border border-white/5 rounded-2xl px-5 py-4 text-sm font-mono text-white focus:bg-white/10 outline-none transition-all placeholder:text-slate-700 font-bold"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Service Intervalle</label>
                    <button 
                      onClick={() => setVTasks([...vTasks, { id: generateUUID(), label: '', interval: 10000 }])}
                      className="text-[10px] font-bold text-blue-500 uppercase tracking-widest flex items-center gap-1 hover:text-blue-400 transition-colors"
                    >
                      <Plus size={12} /> Neu
                    </button>
                  </div>

                  <div className="flex gap-2 mb-4">
                    <button 
                      onClick={() => setVTasks([...BMW_TASKS.map(t => ({ ...t, id: generateUUID() }))])}
                      className="text-[8px] font-bold bg-white/5 px-2 py-1 rounded text-slate-400 hover:text-blue-400 transition-colors uppercase"
                    >
                      BMW Preset
                    </button>
                    <button 
                      onClick={() => setVTasks([...HONDA_TASKS.map(t => ({ ...t, id: generateUUID() }))])}
                      className="text-[8px] font-bold bg-white/5 px-2 py-1 rounded text-slate-400 hover:text-blue-400 transition-colors uppercase"
                    >
                      Honda Preset
                    </button>
                    <button 
                      onClick={() => setVTasks([...GENERIC_TASKS.map(t => ({ ...t, id: generateUUID() }))])}
                      className="text-[8px] font-bold bg-white/5 px-2 py-1 rounded text-slate-400 hover:text-blue-400 transition-colors uppercase"
                    >
                      Standard
                    </button>
                  </div>

                  <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2 custom-scrollbar">
                    {vTasks.map((task, idx) => (
                      <div key={task.id} className="bg-white/5 border border-white/5 rounded-2xl p-4 space-y-3 relative group">
                        <div className="flex gap-3">
                          <div className="flex-1 space-y-1">
                            <span className="text-[8px] uppercase tracking-widest text-slate-600">Arbeit</span>
                            <input 
                              type="text"
                              value={task.label}
                              onChange={(e) => {
                                const newTasks = [...vTasks];
                                newTasks[idx].label = e.target.value;
                                setVTasks(newTasks);
                              }}
                              placeholder="Ölwechsel"
                              className="w-full bg-transparent border-b border-white/10 focus:border-blue-500 outline-none text-xs text-white py-1 font-bold transition-all"
                            />
                          </div>
                          <div className="w-24 space-y-1">
                            <span className="text-[8px] uppercase tracking-widest text-slate-600">Intervall (KM)</span>
                            <input 
                              type="number"
                              value={task.interval}
                              onChange={(e) => {
                                const newTasks = [...vTasks];
                                newTasks[idx].interval = parseInt(e.target.value) || 0;
                                setVTasks(newTasks);
                              }}
                              className="w-full bg-transparent border-b border-white/10 focus:border-blue-500 outline-none text-xs text-white py-1 font-mono font-bold transition-all"
                            />
                          </div>
                          {vTasks.length > 1 && (
                            <button 
                              onClick={() => setVTasks(vTasks.filter((_, i) => i !== idx))}
                              className="mt-4 p-2 text-slate-700 hover:text-red-500 transition-colors"
                            >
                              <X size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-6 flex gap-4">
                    <button 
                      onClick={() => {
                        setIsAddingVehicle(false);
                        resetVForm();
                      }}
                      className="flex-1 px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest border border-white/10 text-slate-400 hover:bg-white/5 transition-all"
                    >
                      Abbrechen
                    </button>
                    <button 
                      onClick={handleAddVehicle}
                      disabled={!vName || !vModel || !vMileage || vTasks.some(t => !t.label || !t.interval)}
                      className="flex-[2] bg-blue-600 text-white px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-[0.2em] shadow-xl shadow-blue-600/20 hover:bg-blue-500 active:scale-95 transition-all disabled:opacity-20 font-black"
                    >
                      {editingVehicleId ? 'Speichern' : 'Hinzufügen'}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Custom Confirm Vehicle Delete Modal */}
      <AnimatePresence>
        {confirmVehicleDeleteId && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setConfirmVehicleDeleteId(null)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm bg-[#1A1F26] border border-red-500/20 rounded-3xl p-8 text-center"
            >
              <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <Trash2 className="w-8 h-8 text-red-500" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2 uppercase tracking-tight">Fahrzeug löschen?</h3>
              <p className="text-sm text-slate-400 mb-8 leading-relaxed">Alle Daten und die komplette Historie dieses Fahrzeugs gehen unwiderruflich verloren!</p>
              <div className="flex gap-4">
                <button 
                  onClick={() => setConfirmVehicleDeleteId(null)}
                  className="flex-1 px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest border border-white/10 text-slate-400 hover:bg-white/5 transition-all"
                >
                  Abbrechen
                </button>
                <button 
                  onClick={() => deleteVehicle(confirmVehicleDeleteId)}
                  className="flex-1 bg-red-600 text-white px-6 py-4 rounded-2xl text-[10px] font-bold uppercase tracking-widest shadow-xl shadow-red-600/20 hover:bg-red-500 transition-all font-black"
                >
                  Löschen
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>

  );
}
