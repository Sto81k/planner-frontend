import React, { useState, useEffect } from 'react';
import './CalendarGrid.css';

const getStartOfWeek = (date) => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
};

const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

const formatDate = (date) => {
  const d = new Date(date);
  return d.toISOString().split('T')[0];
};

const formatTime = (timeValue) => {
  const h = Math.floor(timeValue);
  const m = Math.round((timeValue % 1) * 60);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

// ІДЕАЛЬНИЙ АЛГОРИТМ SIDE-BY-SIDE (Із захистом від битих даних)
const getOverlappingStyles = (dayEvents) => {
  // Очищаємо дані від можливих null або undefined з бази
  const cleanEvents = dayEvents.map(ev => ({
    ...ev,
    _start: Number(ev.startHour) || 0,
    _dur: Number(ev.duration) || 1
  }));

  const sorted = [...cleanEvents].sort((a, b) => a._start - b._start);
  const styles = {};
  const groups = [];
  let currentGroup = [];
  let groupEnd = 0;

  sorted.forEach(ev => {
    const start = ev._start;
    const end = start + ev._dur;
    if (currentGroup.length === 0) {
      currentGroup.push(ev);
      groupEnd = end;
    } else if (start < groupEnd) {
      currentGroup.push(ev);
      groupEnd = Math.max(groupEnd, end);
    } else {
      groups.push(currentGroup);
      currentGroup = [ev];
      groupEnd = end;
    }
  });
  if (currentGroup.length > 0) groups.push(currentGroup);

  groups.forEach(group => {
    const columns = [];
    group.forEach(ev => {
      const start = ev._start;
      const end = start + ev._dur;
      let placed = false;
      for (let i = 0; i < columns.length; i++) {
        if (columns[i] <= start) {
          columns[i] = end;
          ev.column = i;
          placed = true;
          break;
        }
      }
      if (!placed) {
        ev.column = columns.length;
        columns.push(end);
      }
    });

    const numColumns = columns.length || 1;
    group.forEach(ev => {
      styles[ev._id] = {
        width: `calc(${100 / numColumns}% - 2px)`,
        left: `${(100 / numColumns) * ev.column}%`,
        zIndex: 10 + ev.column
      };
    });
  });
  return styles;
};

export default function CalendarGrid() {
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const allSlots = Array.from({ length: 96 }, (_, i) => i * 0.25);
  const durationOptions = Array.from({ length: 48 }, (_, i) => (i + 1) * 0.25);
  const PIXELS_PER_HOUR = 60; 
  
  const [calendars, setCalendars] = useState(() => {
    const saved = localStorage.getItem('sharedCalendars');
    return saved ? JSON.parse(saved) : [{ id: 'me', name: 'Мій Календар' }];
  });
  
  useEffect(() => { localStorage.setItem('sharedCalendars', JSON.stringify(calendars)); }, [calendars]);

  const [activeCalendarId, setActiveCalendarId] = useState('me');
  const isReadOnly = activeCalendarId !== 'me';
  
  const [isAddPersonModalOpen, setIsAddPersonModalOpen] = useState(false);
  const [newPersonEmail, setNewPersonEmail] = useState(''); 
  
  const systemType = { _id: '000000000000000000000000', name: 'Інше', color: '#1a73e8', isSystem: true };
  const [taskTypes, setTaskTypes] = useState([systemType]);
  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeColor, setNewTypeColor] = useState('#8e24aa'); 
  const colorPresets = ['#1a73e8', '#d93025', '#1e8e3e', '#f29900', '#8e24aa', '#0097a7', '#3f51b5', '#e91e63', '#795548', '#607d8b'];
  
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  
  const [dragState, setDragState] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [newTask, setNewTask] = useState({ title: '', typeId: '000000000000000000000000', isAllDay: false, repeatable: false, repeatInterval: 1, repeatDays: [] });
  const [seriesPrompt, setSeriesPrompt] = useState(null);

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };

  useEffect(() => {
    Promise.all([
      fetch(`${API_URL}/api/calendar/events`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/calendar/categories`, { headers }).then(res => res.json())
    ])
    .then(([fetchedEvents, fetchedCategories]) => {
      setEvents(Array.isArray(fetchedEvents) ? fetchedEvents.map(ev => ({ ...ev, calendarId: 'me' })) : []);
      const mergedTypes = [systemType, ...(Array.isArray(fetchedCategories) ? fetchedCategories.filter(c => c._id !== '000000000000000000000000') : [])];
      setTaskTypes(mergedTypes);
      setIsLoading(false);
    })
    .catch(err => { console.error(err); setIsLoading(false); });
  }, []);

  const notifyDataChanged = () => window.dispatchEvent(new Event('dataChanged'));

  // ================= СТВОРЕННЯ ПОДІЙ (DRAG/CLICK НА СІТЦІ) =================
  const handleMouseDown = (dateStr, slotTime) => {
    if (isReadOnly) return;
    setDragState({ date: dateStr, startHour: slotTime, currentHour: slotTime });
  };
  
  const handleMouseEnter = (dateStr, slotTime) => {
    if (dragState && dragState.date === dateStr) {
      setDragState({ ...dragState, currentHour: slotTime });
    }
  };
  
  const handleMouseUp = () => {
    if (dragState) {
      const start = Math.min(dragState.startHour, dragState.currentHour);
      const end = Math.max(dragState.startHour, dragState.currentHour);
      const dateObj = new Date(dragState.date);
      const dayIdx = dateObj.getDay() === 0 ? 6 : dateObj.getDay() - 1;

      setNewTask({ 
        title: '', 
        typeId: taskTypes[0]?._id || systemType._id, 
        isAllDay: false, 
        repeatable: false, 
        repeatInterval: 1, 
        repeatDays: [dayIdx],
        date: dragState.date, 
        startHour: start, 
        duration: end - start + 0.25 
      });
      setEditingEvent(null);
      setIsModalOpen(true);
      setDragState(null);
    }
  };

  // --- КЕРУВАННЯ КАТЕГОРІЯМИ ТА СПІЛЬНИМИ КАЛЕНДАРЯМИ ---
  const handleAddCustomType = async (e) => {
    e.preventDefault();
    if (!newTypeName.trim()) return;
    try {
      const res = await fetch(`${API_URL}/api/calendar/categories`, { method: 'POST', headers, body: JSON.stringify({ name: newTypeName.trim(), color: newTypeColor }) });
      const newCat = await res.json();
      setTaskTypes([...taskTypes, newCat]);
      setNewTypeName(''); setIsTypeModalOpen(false); notifyDataChanged();
    } catch (err) { console.error(err); }
  };

  const handleDeleteType = async (typeId) => {
    if (typeId === '000000000000000000000000') return;
    try {
      await fetch(`${API_URL}/api/calendar/categories/${typeId}`, { method: 'DELETE', headers });
      setTaskTypes(taskTypes.filter(t => t._id !== typeId));
      setEvents(events.map(ev => ev.categoryId === typeId ? { ...ev, categoryId: null } : ev));
      notifyDataChanged();
    } catch (err) { console.error(err); }
  };

  const handleAddPerson = async (e) => {
    e.preventDefault();
    if (!newPersonEmail.trim()) return;
    try {
      const res = await fetch(`${API_URL}/api/calendar/events/shared/${newPersonEmail.trim()}`, { headers });
      if (!res.ok) { alert('Користувача з таким Email не знайдено!'); return; }
      const data = await res.json();
      const newCal = { id: data.calendarId, name: data.name };
      if (!calendars.find(c => c.id === data.calendarId)) setCalendars([...calendars, newCal]);
      const otherEvents = data.events.map(ev => ({ ...ev, calendarId: data.calendarId }));
      setEvents(prev => [...prev.filter(ev => ev.calendarId !== data.calendarId), ...otherEvents]);
      setNewPersonEmail(''); setIsAddPersonModalOpen(false); setActiveCalendarId(data.calendarId); 
    } catch (err) { console.error(err); }
  };

  const handleDayToggle = (dayIndex) => {
    setNewTask(prev => ({ ...prev, repeatDays: prev.repeatDays.includes(dayIndex) ? prev.repeatDays.filter(d => d !== dayIndex) : [...prev.repeatDays, dayIndex] }));
  };

  // --- ЗБЕРЕЖЕННЯ / ОНОВЛЕННЯ ЗАДАЧІ ---
  const handleSaveTask = async (e, applyToSeries = false) => {
    e?.preventDefault();
    if (!newTask.title) return;
    if (newTask.repeatable && newTask.repeatDays.length === 0) return alert('Оберіть хоча б один день тижня для повторення!');

    const validCategoryId = newTask.typeId === '000000000000000000000000' ? null : newTask.typeId;
    const baseEvent = { title: newTask.title, categoryId: validCategoryId, isAllDay: newTask.isAllDay, startHour: Number(newTask.startHour), duration: Number(newTask.duration), completed: false };

    try {
      if (editingEvent) {
        if (editingEvent.seriesId && applyToSeries) {
          await fetch(`${API_URL}/api/calendar/events/series/${editingEvent.seriesId}`, { method: 'PUT', headers, body: JSON.stringify({ fromDate: editingEvent.date, updates: baseEvent }) });
          setEvents(events.map(ev => (ev.seriesId === editingEvent.seriesId && new Date(ev.date) >= new Date(editingEvent.date)) ? { ...ev, ...baseEvent } : ev));
        } else {
          const res = await fetch(`${API_URL}/api/calendar/events/${editingEvent._id}`, { method: 'PUT', headers, body: JSON.stringify(baseEvent) });
          const updated = await res.json();
          setEvents(events.map(ev => ev._id === updated._id ? { ...updated, calendarId: 'me' } : ev));
        }
      } else {
        if (newTask.repeatable) {
          const seriesId = Date.now().toString();
          let currentGenDate = new Date(newTask.date);
          const endDate = addDays(currentGenDate, 180); 
          const eventsToInsert = [];
          while (currentGenDate <= endDate) {
            const dayIdx = currentGenDate.getDay() === 0 ? 6 : currentGenDate.getDay() - 1;
            if (newTask.repeatDays.includes(dayIdx)) eventsToInsert.push({ ...baseEvent, date: formatDate(currentGenDate), seriesId });
            currentGenDate = addDays(currentGenDate, 1);
          }
          
          const res = await fetch(`${API_URL}/api/calendar/events`, { method: 'POST', headers, body: JSON.stringify(eventsToInsert) });
          
          // ДЛЯ ЗАХИСТУ: Якщо сервер видав помилку, зупиняємо виконання, щоб не робити .map()
          if (!res.ok) throw new Error('Помилка сервера при збереженні серії');
          
          const savedArr = await res.json();
          setEvents([...events, ...savedArr.map(ev => ({ ...ev, calendarId: 'me' }))]);
        } else {
          const res = await fetch(`${API_URL}/api/calendar/events`, { method: 'POST', headers, body: JSON.stringify({ ...baseEvent, date: newTask.date }) });
          const saved = await res.json();
          setEvents([...events, { ...saved, calendarId: 'me' }]);
        }
      }
      notifyDataChanged();
    } catch (err) { alert('Виникла помилка при збереженні події.'); }

    setIsModalOpen(false); setSeriesPrompt(null);
  };

  const confirmMove = async (applyToSeries) => {
    const { targetEvent, updatedData } = seriesPrompt;
    try {
      if (applyToSeries) {
        const diffDays = Math.round((new Date(updatedData.date) - new Date(targetEvent.date)) / 86400000);
        await fetch(`${API_URL}/api/calendar/events/series/${targetEvent.seriesId}`, { method: 'PUT', headers, body: JSON.stringify({ fromDate: targetEvent.date, updates: { startHour: updatedData.startHour, isAllDay: updatedData.isAllDay } }) });
        setEvents(events.map(ev => {
          if (ev.seriesId === targetEvent.seriesId && new Date(ev.date) >= new Date(targetEvent.date)) {
            const evDate = new Date(ev.date); evDate.setDate(evDate.getDate() + diffDays);
            return { ...ev, date: formatDate(evDate), startHour: updatedData.startHour, isAllDay: updatedData.isAllDay };
          }
          return ev;
        }));
      } else {
        const res = await fetch(`${API_URL}/api/calendar/events/${targetEvent._id}`, { method: 'PUT', headers, body: JSON.stringify({ ...updatedData, seriesId: null }) });
        const updated = await res.json();
        setEvents(events.map(ev => ev._id === updated._id ? { ...updated, calendarId: 'me' } : ev));
      }
      notifyDataChanged();
    } catch (err) {} setSeriesPrompt(null);
  };

  const confirmDelete = async (applyToSeries) => {
    const targetEvent = seriesPrompt.targetEvent;
    try {
      if (applyToSeries) {
        await fetch(`${API_URL}/api/calendar/events/series/${targetEvent.seriesId}/${targetEvent.date}`, { method: 'DELETE', headers });
        setEvents(events.filter(ev => !(ev.seriesId === targetEvent.seriesId && new Date(ev.date) >= new Date(targetEvent.date))));
      } else {
        await fetch(`${API_URL}/api/calendar/events/${targetEvent._id}`, { method: 'DELETE', headers });
        setEvents(events.filter(ev => ev._id !== targetEvent._id));
      }
      notifyDataChanged();
    } catch (err) {} setSeriesPrompt(null);
  };

  const handleDeleteClick = (ev, e) => {
    e.stopPropagation(); if (isReadOnly) return;
    if (ev.seriesId) setSeriesPrompt({ action: 'delete', targetEvent: ev });
    else { fetch(`${API_URL}/api/calendar/events/${ev._id}`, { method: 'DELETE', headers }).then(() => { setEvents(events.filter(eObj => eObj._id !== ev._id)); notifyDataChanged(); }); }
  };

  // --- DRAG & DROP ПЕРЕТЯГУВАННЯ ---
  const handleDragStart = (e, ev) => {
    if (isReadOnly) { e.preventDefault(); return; }
    const rect = e.currentTarget.getBoundingClientRect();
    const offsetY = e.clientY - rect.top; 
    e.dataTransfer.setData('application/json', JSON.stringify({ id: ev._id, grabOffsetY: offsetY }));
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => e.target.style.opacity = '0.5', 0);
  };
  const handleDragEnd = (e) => { e.target.style.opacity = '1'; };

  const handleColumnDrop = async (e, targetDate) => {
    e.preventDefault(); if (isReadOnly) return;
    try {
      const dataStr = e.dataTransfer.getData('application/json'); if (!dataStr) return;
      const data = JSON.parse(dataStr);
      const ev = events.find(event => event._id === data.id); if (!ev) return;
      
      const rect = e.currentTarget.getBoundingClientRect();
      const dropY = e.clientY - rect.top; 
      const exactTopY = dropY - data.grabOffsetY;
      
      let targetHour = Math.max(0, Math.round(exactTopY / 15)) * 0.25;
      const evDur = Number(ev.duration) || 1;
      if (targetHour + evDur > 24) targetHour = 24 - evDur;

      const updatedData = { date: targetDate, startHour: targetHour, isAllDay: false };
      if (ev.seriesId) setSeriesPrompt({ action: 'move', targetEvent: ev, updatedData });
      else {
        const res = await fetch(`${API_URL}/api/calendar/events/${ev._id}`, { method: 'PUT', headers, body: JSON.stringify(updatedData) });
        const updated = await res.json();
        setEvents(events.map(event => event._id === ev._id ? { ...updated, calendarId: 'me' } : event)); notifyDataChanged();
      }
    } catch (err) {}
  };

  const handleDropAllDay = async (e, targetDate) => {
    e.preventDefault(); if (isReadOnly) return;
    try {
      const dataStr = e.dataTransfer.getData('application/json'); if (!dataStr) return;
      const data = JSON.parse(dataStr);
      const ev = events.find(event => event._id === data.id); if (!ev) return;

      const updatedData = { date: targetDate, startHour: null, isAllDay: true };
      if (ev.seriesId) setSeriesPrompt({ action: 'move', targetEvent: ev, updatedData });
      else {
        const res = await fetch(`${API_URL}/api/calendar/events/${ev._id}`, { method: 'PUT', headers, body: JSON.stringify(updatedData) });
        const updated = await res.json();
        setEvents(events.map(event => event._id === ev._id ? { ...updated, calendarId: 'me' } : event)); notifyDataChanged();
      }
    } catch (err) {}
  };

  // --- ЗМІНА РОЗМІРУ (RESIZE) ---
  const [resizingEvent, setResizingEvent] = useState(null);
  const startResize = (e, ev) => { e.stopPropagation(); e.preventDefault(); if (isReadOnly) return; setResizingEvent({ id: ev._id, startY: e.clientY, originalDuration: Number(ev.duration) || 1 }); };

  useEffect(() => {
    if (!resizingEvent) return;
    const handleMouseMove = (e) => {
      const deltaY = e.clientY - resizingEvent.startY;
      const deltaHours = Math.round(deltaY / 15) * 0.25; 
      let newDuration = Math.max(0.25, resizingEvent.originalDuration + deltaHours);
      setEvents(prev => prev.map(ev => ev._id === resizingEvent.id ? { ...ev, duration: newDuration } : ev));
    };
    const handleMouseUp = async () => {
      const evToSave = events.find(e => e._id === resizingEvent.id);
      setResizingEvent(null);
      if (evToSave) { await fetch(`${API_URL}/api/calendar/events/${evToSave._id}`, { method: 'PUT', headers, body: JSON.stringify({ duration: evToSave.duration }) }); notifyDataChanged(); }
      window.removeEventListener('mousemove', handleMouseMove); window.removeEventListener('mouseup', handleMouseUp);
    };
    window.addEventListener('mousemove', handleMouseMove); window.addEventListener('mouseup', handleMouseUp);
    return () => { window.removeEventListener('mousemove', handleMouseMove); window.removeEventListener('mouseup', handleMouseUp); };
  }, [resizingEvent, events]);

  const openEditModal = (ev, e) => {
    e.stopPropagation(); if (isReadOnly) return; setEditingEvent(ev);
    setNewTask({ title: ev.title, typeId: ev.categoryId || systemType._id, startHour: Number(ev.startHour) || 0, duration: Number(ev.duration) || 1, isAllDay: ev.isAllDay, date: ev.date, repeatable: !!ev.seriesId, repeatInterval: 1, repeatDays: [new Date(ev.date).getDay() === 0 ? 6 : new Date(ev.date).getDay() - 1] });
    setIsModalOpen(true);
  };

  const startOfWeek = getStartOfWeek(currentDate);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(startOfWeek, i);
    return { name: ['НД', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'][d.getDay()], dateNum: d.getDate(), fullDate: formatDate(d), dayIndex: d.getDay() === 0 ? 6 : d.getDay() - 1 };
  });
  const todayStr = formatDate(new Date());
  const displayedEvents = events.filter(e => e.calendarId === activeCalendarId);

  if (isLoading) return <div style={{ padding: '20px', color: '#6b7280' }}>Завантаження календаря...</div>;

  return (
    <div className="calendar-grid-container" onMouseUp={handleMouseUp} onMouseLeave={() => setDragState(null)}>
      
      {/* ХЕДЕР ТАБІВ */}
      <div className="global-column-header">
        <div className="tabs" style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
          {calendars.map(cal => (
            <div key={cal.id} style={{ display: 'flex', alignItems: 'center', background: activeCalendarId === cal.id ? '#1a73e8' : '#fff', border: '1px solid #dadce0', borderRadius: '4px', overflow: 'hidden' }}>
              <button style={{ background: 'none', border: 'none', padding: '6px 12px', color: activeCalendarId === cal.id ? 'white' : '#3c4043', cursor: 'pointer', fontSize: '14px' }} onClick={() => setActiveCalendarId(cal.id)}>{cal.name}</button>
              {cal.id !== 'me' && <button style={{ background: 'none', border: 'none', padding: '6px 8px', color: activeCalendarId === cal.id ? 'rgba(255,255,255,0.7)' : '#9aa0a6', cursor: 'pointer', fontSize: '12px' }} onClick={(e) => { e.stopPropagation(); setCalendars(calendars.filter(c => c.id !== cal.id)); setEvents(events.filter(ev => ev.calendarId !== cal.id)); if (activeCalendarId === cal.id) setActiveCalendarId('me'); }} title="Видалити календар">✕</button>}
            </div>
          ))}
        </div>
        <div className="header-actions">
          <button className="action-text-btn" onClick={() => setIsTypeModalOpen(true)}>+ Вид задачі</button>
          <button className="action-text-btn" onClick={() => setIsAddPersonModalOpen(true)}>+ Додати людину</button>
        </div>
      </div>

      <div className="calendar-toolbar">
        <div className="toolbar-left">
          <button className="nav-btn" onClick={() => setCurrentDate(new Date())}>Сьогодні</button>
          <div className="nav-arrows">
            <button onClick={() => setCurrentDate(addDays(currentDate, -7))}>&lt;</button>
            <button onClick={() => setCurrentDate(addDays(currentDate, 7))}>&gt;</button>
          </div>
          <h2 className="current-month">{startOfWeek.toLocaleString('uk-UA', { month: 'long', year: 'numeric' })}</h2>
        </div>
        {isReadOnly && <span className="read-only-badge">Тільки для читання</span>}
      </div>

      <div className="calendar-scroll-area">
        
        {/* ШАПКА ДНІВ І ALL-DAY */}
        <div className="calendar-sticky-header">
          <div className="calendar-days-header">
            <div className="gmt-spacer">GMT+3</div>
            {weekDays.map((day, idx) => (
              <div key={idx} className={`day-column-header ${day.fullDate === todayStr ? 'current-day' : ''}`}><span className="day-name">{day.name}</span><span className="day-number">{day.dateNum}</span></div>
            ))}
          </div>

          <div className="all-day-row">
            <div className="gmt-spacer">All-day</div>
            <div className="all-day-grid">
              {weekDays.map((day, idx) => (
                <div key={`allday-${idx}`} className={`all-day-cell ${day.fullDate === todayStr ? 'current-day-col' : ''}`} onDragOver={(e) => { if(!isReadOnly) e.preventDefault(); }} onDrop={(e) => handleDropAllDay(e, day.fullDate)}>
                  {displayedEvents.filter(e => e.isAllDay && e.date === day.fullDate).map(ev => {
                    const t = taskTypes.find(type => type._id === ev.categoryId) || systemType;
                    return (
                      <div key={ev._id} className={`all-day-event ${ev.completed ? 'completed-event' : ''}`} style={{backgroundColor: t.color}} onClick={(e) => openEditModal(ev, e)} draggable={!isReadOnly} onDragStart={(e) => handleDragStart(e, ev)} onDragEnd={handleDragEnd}>
                        {ev.seriesId && <input type="checkbox" checked={ev.completed} onChange={(e) => { e.stopPropagation(); setEvents(events.map(eObj => eObj._id === ev._id ? {...eObj, completed: !eObj.completed} : eObj)); fetch(`${API_URL}/api/calendar/events/${ev._id}`, {method: 'PUT', headers, body: JSON.stringify({completed: !ev.completed})}).then(notifyDataChanged); }} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} className="event-checkbox"/>}
                        <span>{ev.title}</span>
                        {!isReadOnly && <button className="delete-event-btn" onClick={(e) => handleDeleteClick(ev, e)}>✕</button>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ТІЛО КАЛЕНДАРЯ */}
        <div className="calendar-body">
          
          {/* ЛІВА КОЛОНКА: Вісь часу */}
          <div className="calendar-time-axis">
            {hours.map((hour) => (
              <div key={hour} className="time-slot-label">
                {hour !== 0 && <span>{hour.toString().padStart(2, '0')}:00</span>}
              </div>
            ))}
          </div>

          {/* ПРАВА КОЛОНКА: Головна сітка */}
          <div className="calendar-main-grid">
            
            {/* ФОН (Абсолютний, лежить на самому дні) */}
            <div className="grid-background">
              {hours.map(hour => <div key={`bg-${hour}`} className="grid-row-line"></div>)}
            </div>

            {/* КОЛОНКИ ДНІВ І ПОДІЇ (Абсолютні, лежать ідеально поверх фону) */}
            <div className="grid-columns">
              
              {weekDays.map((day, idx) => {
                const dayEvs = displayedEvents.filter(e => !e.isAllDay && e.date === day.fullDate);
                const overlappingStyles = getOverlappingStyles(dayEvs); 

                return (
                  <div key={`col-${idx}`} className={`day-column ${day.fullDate === todayStr ? 'current-day-col' : ''}`} style={{ position: 'relative', flex: 1, minWidth: '100px', height: `${24 * 60}px`, borderRight: '1px solid #f1f3f4' }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => handleColumnDrop(e, day.fullDate)}>
                    
                    {/* СІТКА ВИДІЛЕННЯ */}
                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1 }}>
                      {allSlots.map((slotTime) => {
                        const isDraggingHere = dragState && dragState.date === day.fullDate && slotTime >= Math.min(dragState.startHour, dragState.currentHour) && slotTime <= Math.max(dragState.startHour, dragState.currentHour);
                        return (
                          <div 
                            key={`slot-${slotTime}`} 
                            style={{ height: '15px', borderBottom: '1px dotted rgba(0,0,0,0.05)', boxSizing: 'border-box', backgroundColor: isDraggingHere ? 'rgba(26, 115, 232, 0.3)' : 'transparent', cursor: 'pointer' }}
                            onMouseDown={(e) => { e.preventDefault(); handleMouseDown(day.fullDate, slotTime); }} 
                            onMouseEnter={() => handleMouseEnter(day.fullDate, slotTime)} 
                            onTouchStart={(e) => {
                               if (isReadOnly) return;
                               const dayIdx = new Date(day.fullDate).getDay() === 0 ? 6 : new Date(day.fullDate).getDay() - 1;
                               setNewTask({ title: '', typeId: taskTypes[0]?._id || systemType._id, isAllDay: false, repeatable: false, repeatInterval: 1, repeatDays: [dayIdx], date: day.fullDate, startHour: slotTime, duration: 1 });
                               setEditingEvent(null); setIsModalOpen(true);
                            }}
                          ></div>
                        );
                      })}
                    </div>

                    {day.fullDate === todayStr && <div className="red-time-indicator" style={{ position: 'absolute', left: 0, right: 0, height: '2px', backgroundColor: '#ea4335', top: `${(new Date().getHours() + new Date().getMinutes()/60) * 60}px`, zIndex: 5 }}></div>}

                    {/* РЕНДЕР ПОДІЙ З АБСОЛЮТНИМ ЗАХИСТОМ */}
                    {dayEvs.map(ev => {
                      const typeInfo = taskTypes.find(t => t._id === ev.categoryId) || systemType;
                      const styleInfo = overlappingStyles[ev._id] || { width: '100%', left: '0%', zIndex: 10 };
                      
                      // Жорстка перевірка на NaN
                      const safeStart = Number(ev.startHour) || 0;
                      const safeDur = Number(ev.duration) || 1;

                      return (
                        <div 
                          key={ev._id} 
                          className={`calendar-event ${ev.completed ? 'completed-event' : ''}`} 
                          style={{ 
                            position: 'absolute', borderRadius: '4px', padding: '2px 14px 2px 4px', color: 'white', fontSize: '11px', boxShadow: '0 1px 3px rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.3)', cursor: 'grab', overflow: 'hidden', boxSizing: 'border-box',
                            top: `${safeStart * PIXELS_PER_HOUR}px`, 
                            height: `${safeDur * PIXELS_PER_HOUR}px`, 
                            backgroundColor: typeInfo.color,
                            width: styleInfo.width,
                            left: styleInfo.left,
                            zIndex: styleInfo.zIndex
                          }}
                          onClick={(e) => openEditModal(ev, e)} 
                          draggable={!isReadOnly} 
                          onDragStart={(e) => handleDragStart(e, ev)}
                          onDragEnd={handleDragEnd} 
                        >
                          {!isReadOnly && <button className="delete-event-btn" onClick={(e) => handleDeleteClick(ev, e)} style={{ position: 'absolute', top: '1px', right: '1px', background: 'rgba(0,0,0,0.2)', border: 'none', borderRadius: '4px', width: '16px', height: '16px', color: 'white', fontSize: '10px', cursor: 'pointer', zIndex: 20 }}>✕</button>}
                          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '4px', width: '100%' }}>
                            {ev.seriesId && <input type="checkbox" checked={ev.completed} onChange={(e) => { e.stopPropagation(); setEvents(events.map(eObj => eObj._id === ev._id ? {...eObj, completed: !eObj.completed} : eObj)); fetch(`${API_URL}/api/calendar/events/${ev._id}`, {method: 'PUT', headers, body: JSON.stringify({completed: !ev.completed})}).then(notifyDataChanged); }} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} style={{ margin: 0, marginTop: '2px' }}/>}
                            <span style={{ fontWeight: 500, lineHeight: 1.1, wordBreak: 'break-word', display: '-webkit-box', WebkitLineClamp: 10, WebkitBoxOrient: 'vertical' }}>{ev.title}</span>
                          </div>
                          {!isReadOnly && <div onMouseDown={(e) => startResize(e, ev)} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '6px', cursor: 'ns-resize', zIndex: 10 }} />}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* ================= МОДАЛЬНІ ВІКНА ================= */}
      {isAddPersonModalOpen && (
        <div className="modal-overlay" onMouseDown={() => setIsAddPersonModalOpen(false)}>
          <div className="modal-content mini-modal" onMouseDown={e => e.stopPropagation()}>
            <h3>Додати календар людини</h3>
            <form onSubmit={handleAddPerson} className="add-type-form">
              <input required type="email" placeholder="Введіть Email користувача..." value={newPersonEmail} onChange={e => setNewPersonEmail(e.target.value)} className="new-type-input" autoFocus />
              <div className="modal-actions">
                <button type="button" onClick={() => setIsAddPersonModalOpen(false)} className="btn-cancel">Скасувати</button>
                <button type="submit" className="btn-save">Додати</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isModalOpen && !seriesPrompt && (
        <div className="modal-overlay" onMouseDown={() => setIsModalOpen(false)}>
          <div className="modal-content large-modal" onMouseDown={(e) => e.stopPropagation()}>
            <h3>{editingEvent ? 'Редагувати задачу' : 'Нова задача'}</h3>
            <form onSubmit={(e) => { e.preventDefault(); if (editingEvent?.seriesId) setSeriesPrompt({ action: 'edit', targetEvent: editingEvent }); else handleSaveTask(e, false); }} className="modal-form">
              <div className="form-group"><input required autoFocus type="text" className="title-input" value={newTask.title} onChange={e => setNewTask({...newTask, title: e.target.value})} placeholder="Назва задачі..." /></div>
              <div className="inline-group"><label className="checkbox-label"><input type="checkbox" checked={newTask.isAllDay} onChange={e => setNewTask({...newTask, isAllDay: e.target.checked})} />Весь день</label></div>
              {!newTask.isAllDay && (
                <div className="form-group row-group">
                  <div>
                    <label>Початок:</label>
                    <select value={newTask.startHour} onChange={e => setNewTask({...newTask, startHour: Number(e.target.value)})}>
                      {allSlots.map(val => <option key={val} value={val}>{formatTime(val)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label>Тривалість:</label>
                    <select value={newTask.duration} onChange={e => setNewTask({...newTask, duration: Number(e.target.value)})}>
                      {durationOptions.map(val => { const h = Math.floor(val); const m = Math.round((val % 1) * 60); return <option key={val} value={val}>{h > 0 ? `${h} год ` : ''}{m > 0 ? `${m} хв` : ''}</option>; })}
                    </select>
                  </div>
                </div>
              )}
              <div className="form-group"><label>Вид задачі:</label><select value={newTask.typeId} onChange={e => setNewTask({...newTask, typeId: e.target.value})}>{taskTypes.map(type => <option key={type._id} value={type._id}>{type.name}</option>)}</select></div>
              <div className="form-group advanced-repeat">
                <label className="checkbox-label bold-label"><input type="checkbox" checked={newTask.repeatable} onChange={e => setNewTask({...newTask, repeatable: e.target.checked})} />Повторювати задачу</label>
                {newTask.repeatable && (
                  <div className="repeat-settings">
                    <div className="repeat-interval">Повторювати кожні: <input type="number" min="1" max="10" value={newTask.repeatInterval} onChange={e => setNewTask({...newTask, repeatInterval: Number(e.target.value)})} /> тижн.</div>
                    <div className="repeat-days">{['ПН','ВТ','СР','ЧТ','ПТ','СБ','НД'].map((d, i) => <button key={i} type="button" className={`day-circle ${newTask.repeatDays.includes(i) ? 'selected' : ''}`} onClick={() => handleDayToggle(i)}>{d}</button>)}</div>
                  </div>
                )}
              </div>
              <div className="modal-actions"><button type="button" onClick={() => setIsModalOpen(false)} className="btn-cancel">Скасувати</button><button type="submit" className="btn-save">Зберегти</button></div>
            </form>
          </div>
        </div>
      )}

      {isTypeModalOpen && (
        <div className="modal-overlay" onMouseDown={() => setIsTypeModalOpen(false)}>
          <div className="modal-content type-manager-modal" onMouseDown={e => e.stopPropagation()}>
            <div className="modal-header"><h3>Види задач</h3><button className="close-x-btn" onClick={() => setIsTypeModalOpen(false)}>✕</button></div>
            <div className="types-badge-container">
              {taskTypes.map(t => (
                <div key={t._id} className="type-edit-badge"><span className="color-dot" style={{ backgroundColor: t.color }}></span><span className="type-name-text">{t.name}</span>{!t.isSystem && (<button type="button" className="delete-badge-btn" onClick={() => handleDeleteType(t._id)} title="Видалити">✕</button>)}</div>
              ))}
            </div>
            <hr className="divider" />
            <form onSubmit={handleAddCustomType} className="add-type-form">
              <h4>Створити нову категорію</h4>
              <input required type="text" placeholder="Назва (напр. Універ)..." value={newTypeName} onChange={e => setNewTypeName(e.target.value)} className="new-type-input" />
              <div className="color-picker-section">
                <label>Колір:</label>
                <div className="presets-row">
                  {colorPresets.map(c => <div key={c} onClick={() => setNewTypeColor(c)} className={`preset-circle ${newTypeColor === c ? 'active-preset' : ''}`} style={{ backgroundColor: c }} />)}
                  <input type="color" value={newTypeColor} onChange={e => setNewTypeColor(e.target.value)} className="custom-hex-input" title="Власний колір" />
                </div>
              </div>
              <button type="submit" className="btn-save full-width-btn">Додати категорію</button>
            </form>
          </div>
        </div>
      )}

      {seriesPrompt && (
        <div className="modal-overlay">
          <div className="modal-content mini-modal">
            <h3>Зміна повторюваної події</h3>
            <p>Ця подія є частиною ланцюга. Як ви хочете застосувати зміни?</p>
            <div className="series-actions">
              <button onClick={() => { if (seriesPrompt.action === 'delete') confirmDelete(false); else if (seriesPrompt.action === 'move') confirmMove(false); else handleSaveTask(null, false); }}>Тільки цю подію</button>
              <button className="primary-action" onClick={() => { if (seriesPrompt.action === 'delete') confirmDelete(true); else if (seriesPrompt.action === 'move') confirmMove(true); else handleSaveTask(null, true); }}>Цю подію і всі майбутні</button>
            </div>
            <button className="btn-cancel full-width" onClick={() => setSeriesPrompt(null)}>Скасувати</button>
          </div>
        </div>
      )}
    </div>
  );
}