import React, { useState, useRef, useEffect, memo } from 'react';
import './NotionClone.css';

// Генератор унікальних ID для БЛОКІВ (залишається локальним)
const uid = () => Date.now().toString(36) + Math.random().toString(36).substr(2);

const createBlock = (type = 'text', content = '', props = {}) => ({
  id: uid(),
  type,
  content,
  isOpen: true,
  checked: false,
  color: 'default',
  isBold: false,
  icon: '💡',
  indent: 0,
  ...props
});

// ================== МЕМОІЗОВАНИЙ CONTENT-EDITABLE ==================
const EditableBlock = memo(({ html, className, placeholder, onInput, onKeyDown, onFocus, blockRef }) => {
  const contentEditableRef = useRef(null);
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  useEffect(() => {
    if (contentEditableRef.current && html !== contentEditableRef.current.innerHTML) {
      contentEditableRef.current.innerHTML = html;
    }
  }, [html]);

  return (
    <div
      ref={(el) => {
        contentEditableRef.current = el;
        if (blockRef) blockRef(el);
      }}
      className={className}
      contentEditable
      suppressContentEditableWarning
      onInput={(e) => onInput(e.currentTarget.innerHTML, e.currentTarget.innerText)}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      data-placeholder={placeholder}
      spellCheck={false}
    />
  );
});

export default function NotionClone() {
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
  const [notes, setNotes] = useState([]);
  const [activeNote, setActiveNote] = useState(null); // Тепер зберігає повний об'єкт нотатки
  const [isLoading, setIsLoading] = useState(true);
  const [noteToDelete, setNoteToDelete] = useState(null);

  // --- 1. ЧИТАННЯ (Завантаження списку без блоків) ---
  useEffect(() => {
    const token = localStorage.getItem('token');
    fetch(`${API_URL}/api/notes`, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
      .then(res => res.json())
      .then(data => {
        setNotes(data);
        setIsLoading(false);
      })
      .catch(err => console.error('Помилка завантаження нотаток:', err));
  }, []);

  // --- 2. АВТОЗБЕРЕЖЕННЯ (Debounce 1 секунда) ---
  useEffect(() => {
    if (!activeNote) return;

    const timer = setTimeout(() => {
      const token = localStorage.getItem('token');
      fetch(`${API_URL}/api/notes/${activeNote._id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ title: activeNote.title, blocks: activeNote.blocks })
      }).catch(err => console.error('Помилка автозбереження:', err));
    }, 1000); // Чекаємо 1 секунду після останньої зміни

    return () => clearTimeout(timer); // Скидаємо таймер, якщо користувач продовжує друкувати
  }, [activeNote]);

  // --- 3. СТВОРЕННЯ СТОРІНКИ ---
  const handleCreateNote = async () => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/api/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ title: '', blocks: [createBlock('text')] })
      });
      const newNote = await res.json();
      setNotes([newNote, ...notes]);
      setActiveNote(newNote); // Одразу відкриваємо створену
    } catch (err) { console.error('Помилка створення:', err); }
  };

  // --- 4. ВІДКРИТТЯ СТОРІНКИ (Завантаження блоків) ---
  const openNote = async (noteId) => {
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`${API_URL}/api/notes/${noteId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const fullNote = await res.json();
      setActiveNote(fullNote);
    } catch (err) { console.error('Помилка відкриття:', err); }
  };

  // --- 5. ЗАКРИТТЯ СТОРІНКИ (Повернення в Keep) ---
  const closeNote = () => {
    // Оновлюємо заголовок у локальному списку, щоб він одразу змінився візуально
    setNotes(notes.map(n => n._id === activeNote._id ? { ...n, title: activeNote.title } : n));
    setActiveNote(null);
  };

  // --- 6. ВИДАЛЕННЯ СТОРІНКИ ---
  const confirmDelete = async () => {
    const token = localStorage.getItem('token');
    try {
      await fetch(`${API_URL}/api/notes/${noteToDelete}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      setNotes(notes.filter(n => n._id !== noteToDelete));
      setNoteToDelete(null);
    } catch (err) { console.error('Помилка видалення:', err); }
  };

  if (isLoading) return <div style={{ padding: '20px', color: '#6b7280' }}>Завантаження сторінок...</div>;

  // РЕЖИМ KEEP (СІТКА)
  if (!activeNote) {
    return (
      <div className="notion-container" style={{ padding: '15px' }}>
        <div className="keep-header">
          <button className="create-note-btn" onClick={handleCreateNote}>
            <span className="plus-icon">+</span> Нова сторінка
          </button>
        </div>
        <div className="notes-grid">
          {notes.map(note => (
            <div key={note._id} className="note-card" onClick={() => openNote(note._id)}>
              <h4 className="note-card-title">{note.title || 'Без назви'}</h4>
              <p className="note-card-preview">
                Оновлено: {new Date(note.updatedAt).toLocaleDateString('uk-UA')}
              </p>
              <button className="delete-note-btn" onClick={(e) => { e.stopPropagation(); setNoteToDelete(note._id); }}>✕</button>
            </div>
          ))}
          {notes.length === 0 && <p className="empty-msg">У вас ще немає сторінок.</p>}
        </div>

        {noteToDelete && (
          <div className="modal-overlay" onMouseDown={() => setNoteToDelete(null)} style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div className="modal-content" onMouseDown={e => e.stopPropagation()} style={{ background: 'white', padding: '20px', borderRadius: '8px', width: '300px' }}>
              <h3 style={{ margin: '0 0 10px 0', fontSize: '16px' }}>Видалити сторінку?</h3>
              <p style={{ fontSize: '13px', color: '#6b7280', marginBottom: '20px' }}>Цю дію неможливо скасувати.</p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button onClick={() => setNoteToDelete(null)} style={{ padding: '6px 12px', border: 'none', background: '#f3f4f6', borderRadius: '4px', cursor: 'pointer' }}>Скасувати</button>
                <button onClick={confirmDelete} style={{ padding: '6px 12px', border: 'none', background: '#d93025', color: 'white', borderRadius: '4px', cursor: 'pointer' }}>Видалити</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // РЕЖИМ РЕДАКТОРА
  return (
    <NotionEditor 
      note={activeNote} 
      updateNote={setActiveNote} // Передаємо функцію оновлення стейту
      goBack={closeNote} 
    />
  );
}

// ================== БЛОКОВИЙ РЕДАКТОР ==================
function NotionEditor({ note, updateNote, goBack }) {
  const blocks = note.blocks || [];
  
  // Коли редактор оновлює блоки, він відправляє їх у батьківський компонент
  const setBlocks = (newBlocks) => updateNote({ ...note, blocks: newBlocks });

  const [menuState, setMenuState] = useState({ type: null, blockIndex: null, x: 0, y: 0 }); 
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [selectedIds, setSelectedIds] = useState(new Set());
  
  const blockRefs = useRef([]);

  // Глобальний обробник видалення виділених блоків
  useEffect(() => {
    const handleGlobalKey = (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.size > 0) {
        e.preventDefault();
        const newBlocks = blocks.filter(b => !selectedIds.has(b.id));
        setBlocks(newBlocks.length > 0 ? newBlocks : [createBlock('text')]);
        setSelectedIds(new Set());
      }
    };
    document.addEventListener('keydown', handleGlobalKey);
    return () => document.removeEventListener('keydown', handleGlobalKey);
  }, [selectedIds, blocks]);

  const handleInput = (html, text, index) => {
    const newBlocks = [...blocks];
    newBlocks[index].content = html;
    
    if (text.endsWith('/')) {
      const rect = blockRefs.current[index].getBoundingClientRect();
      let yPos = rect.bottom + 5;
      if (yPos + 300 > window.innerHeight) yPos = rect.top - 305;
      setMenuState({ type: 'slash', blockIndex: index, x: rect.left, y: yPos });
    } else if (menuState.type === 'slash') {
      setMenuState({ type: null, blockIndex: null, x: 0, y: 0 });
    }
    
    updateNote({ ...note, blocks: newBlocks });
  };

  const handleKeyDown = (e, index) => {
    const newBlocks = [...blocks];
    const currentBlock = newBlocks[index];

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        currentBlock.indent = Math.max(0, currentBlock.indent - 1);
      } else {
        currentBlock.indent = Math.min(3, currentBlock.indent + 1);
      }
      setBlocks(newBlocks);
      return;
    }

    if (e.key === 'Enter') {
      if (e.shiftKey || currentBlock.type === 'text' || currentBlock.type === 'callout') {
        return; 
      }

      e.preventDefault();
      const currentIndent = currentBlock.indent;
      const isParentToggle = currentBlock.type === 'toggle' && currentBlock.isOpen;
      
      if (currentBlock.content === '') {
        if (currentIndent > 0) {
          currentBlock.indent -= 1;
          setBlocks(newBlocks);
          return;
        }
        if (currentBlock.type !== 'text') {
          currentBlock.type = 'text';
          setBlocks(newBlocks);
          return;
        }
      }

      let insertIndex = index + 1;
      let newIndent = currentIndent;
      let newType = 'text';

      if (isParentToggle) {
        newIndent = currentIndent + 1; 
      } else {
        const listTypes = ['ul', 'ol', 'todo'];
        if (listTypes.includes(currentBlock.type)) newType = currentBlock.type;
      }

      const newBlock = createBlock(newType, '', { indent: newIndent });
      newBlocks.splice(insertIndex, 0, newBlock);
      setBlocks(newBlocks);
      setTimeout(() => blockRefs.current[insertIndex]?.focus(), 10);
      return;
    }

    if (e.key === 'Backspace' && blockRefs.current[index].innerText.trim() === '') {
      e.preventDefault();
      if (currentBlock.type !== 'text') {
        currentBlock.type = 'text'; 
        setBlocks(newBlocks);
      } else if (blocks.length > 1) {
        newBlocks.splice(index, 1);
        setBlocks(newBlocks);
        setTimeout(() => blockRefs.current[Math.max(0, index - 1)]?.focus(), 10);
      }
    }
  };

  const executeAction = (action, value) => {
    let newBlocks = [...blocks];
    const { blockIndex, type } = menuState;

    if (action === 'change_type') {
      if (type === 'plus') {
        let insertIndex = blockIndex + 1;
        let newIndent = newBlocks[blockIndex].indent;
        if (newBlocks[blockIndex].type === 'toggle' && newBlocks[blockIndex].isOpen) {
          newIndent += 1; 
        } else {
          while (insertIndex < newBlocks.length && newBlocks[insertIndex].indent > newBlocks[blockIndex].indent) insertIndex++;
        }
        const newBlock = createBlock(value, '', { indent: newIndent });
        newBlocks.splice(insertIndex, 0, newBlock);
        setTimeout(() => blockRefs.current[insertIndex]?.focus(), 10);
      } else {
        newBlocks[blockIndex].type = value;
        if (type === 'slash') newBlocks[blockIndex].content = newBlocks[blockIndex].content.replace(/\/$/, '');
        setTimeout(() => blockRefs.current[blockIndex]?.focus(), 10);
      }
    } 
    else if (action === 'delete') {
      if (selectedIds.size > 0) {
        newBlocks = newBlocks.filter(b => !selectedIds.has(b.id));
        setSelectedIds(new Set());
      } else if (blocks.length > 1) {
        let deleteCount = 1;
        while (blockIndex + deleteCount < newBlocks.length && newBlocks[blockIndex + deleteCount].indent > newBlocks[blockIndex].indent) deleteCount++;
        newBlocks.splice(blockIndex, deleteCount);
      }
    } 
    else if (action === 'color') {
      if (selectedIds.size > 0) {
        newBlocks.forEach(b => { if (selectedIds.has(b.id)) b.color = value; });
        setSelectedIds(new Set());
      } else {
        newBlocks[blockIndex].color = value;
      }
    } 
    else if (action === 'duplicate') {
      if (selectedIds.size > 0) {
        const itemsToClone = newBlocks.filter(b => selectedIds.has(b.id)).map(b => ({ ...b, id: uid() }));
        const lastSelectedIndex = newBlocks.findIndex(b => b.id === [...selectedIds][[...selectedIds].length - 1]);
        newBlocks.splice(lastSelectedIndex + 1, 0, ...itemsToClone);
        setSelectedIds(new Set());
      } else {
        const cloned = { ...newBlocks[blockIndex], id: uid() };
        newBlocks.splice(blockIndex + 1, 0, cloned);
      }
    } 
    else if (action === 'toggle_bold') {
      newBlocks[blockIndex].isBold = !newBlocks[blockIndex].isBold;
    } 
    else if (action === 'icon') {
      newBlocks[blockIndex].icon = value;
    }

    if (newBlocks.length === 0) newBlocks = [createBlock('text')];
    setBlocks(newBlocks);
    setMenuState({ type: null, blockIndex: null, x: 0, y: 0 });
  };

  const openMenu = (e, type, index) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    let yPos = rect.bottom + 5;
    if (yPos + 300 > window.innerHeight) yPos = rect.top - 305;
    setMenuState({ type, blockIndex: index, x: rect.left, y: yPos });
  };

  const onDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.currentTarget.closest('.block-row').classList.add('dragging');
  };
  const onDrop = (e, dropIndex) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === dropIndex) return;
    const newBlocks = [...blocks];
    const item = newBlocks.splice(draggedIndex, 1)[0];
    newBlocks.splice(dropIndex, 0, item);
    setBlocks(newBlocks);
    setDraggedIndex(null);
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
  };

  const handleRowMouseDown = (e) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault(); 
  };

  const handleRowClickCapture = (e, id) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.stopPropagation(); 
      e.preventDefault();
      document.activeElement?.blur(); 
      setMenuState({ type: null, blockIndex: null, x: 0, y: 0 }); 
      
      setSelectedIds(prev => {
        const newSet = new Set(prev);
        if (newSet.has(id)) newSet.delete(id);
        else newSet.add(id);
        return newSet;
      });
    }
  };

  let skipUntilIndent = null;
  let currentOlCounters = {};

  const renderedBlocks = blocks.map((block, index) => {
    let isHidden = false;
    if (skipUntilIndent !== null) {
      if (block.indent <= skipUntilIndent) skipUntilIndent = null; 
      else isHidden = true; 
    }
    if (block.type === 'toggle' && !block.isOpen && skipUntilIndent === null) {
      skipUntilIndent = block.indent;
    }

    Object.keys(currentOlCounters).forEach(ind => {
      if (Number(ind) > block.indent) currentOlCounters[ind] = 0;
    });

    let computedNum = 1;
    if (block.type === 'ol') {
      if (!currentOlCounters[block.indent]) currentOlCounters[block.indent] = 0;
      currentOlCounters[block.indent]++;
      computedNum = currentOlCounters[block.indent];
    } else {
      currentOlCounters[block.indent] = 0;
    }

    return { ...block, isHidden, computedNum, originalIndex: index };
  });

  return (
    <div className="notion-editor-wrapper" onClick={(e) => { 
      if (e.shiftKey || e.ctrlKey || e.metaKey) return;
      setMenuState({ type: null }); 
      setSelectedIds(new Set()); 
    }}>
      <button className="back-to-keep-btn" onClick={goBack}>← Всі сторінки</button>
      
      <div className="editor-content">
        <input 
          type="text" className="page-title-input" 
          placeholder="Untitled" 
          value={note.title} 
          onChange={(e) => updateNote({ ...note, title: e.target.value })} 
        />

        <div className="blocks-container">
          {renderedBlocks.map((block) => {
            if (block.isHidden) return null;
            const index = block.originalIndex;
            const isSelected = selectedIds.has(block.id);

            return (
              <div 
                key={block.id} 
                className={`block-row color-${block.color} indent-${block.indent} ${isSelected ? 'selected' : ''}`}
                onDragOver={e => e.preventDefault()}
                onDrop={(e) => onDrop(e, index)}
                onMouseDownCapture={handleRowMouseDown}
                onClickCapture={(e) => handleRowClickCapture(e, block.id)}
              >
                <div className="block-gutter">
                  <div className="gutter-btn plus-btn" onClick={(e) => openMenu(e, 'plus', index)} title="Додати блок">
                    <svg viewBox="0 0 16 16" className="notion-icon"><path d="M7.977 14.963c.407 0 .747-.324.747-.723V8.72h5.362c.399 0 .74-.34.74-.747a.746.746 0 00-.74-.738H8.724V1.73c0-.399-.34-.747-.747-.747a.746.746 0 00-.738.747v5.505H1.877c-.4 0-.747.34-.747.738 0 .407.347.747.747.747h5.362v5.52c0 .399.331.723.738.723z" fill="currentColor"></path></svg>
                  </div>
                  <div className="gutter-btn drag-handle" draggable onDragStart={(e) => onDragStart(e, index)} onDragEnd={(e) => e.currentTarget.closest('.block-row').classList.remove('dragging')} onClick={(e) => openMenu(e, 'options', index)} title="Опції та Drag">
                    <svg viewBox="0 0 14 14" className="notion-icon"><path d="M5.25 10.5h3.5a.875.875 0 000-1.75h-3.5a.875.875 0 000 1.75zm0-3.5h3.5a.875.875 0 000-1.75h-3.5a.875.875 0 000 1.75zm0-3.5h3.5a.875.875 0 000-1.75h-3.5a.875.875 0 000 1.75z" fill="currentColor"></path></svg>
                  </div>
                </div>

                <div className={`block-wrapper type-${block.type} ${block.isBold ? 'is-bold' : ''}`}>
                  
                  {block.type === 'ul' && <span className="block-decorator dot">•</span>}
                  {block.type === 'ol' && <span className="block-decorator num">{block.computedNum}.</span>}
                  
                  {block.type === 'todo' && (
                    <input type="checkbox" className="todo-checkbox" checked={block.checked} onChange={() => {
                      const nb = [...blocks]; nb[index].checked = !nb[index].checked; setBlocks(nb);
                    }}/>
                  )}

                  {block.type === 'toggle' && (
                    <span className={`toggle-arrow ${block.isOpen ? 'open' : ''}`} onClick={() => {
                      const nb = [...blocks]; nb[index].isOpen = !nb[index].isOpen; setBlocks(nb);
                    }}>▶</span>
                  )}

                  {block.type === 'callout' && (
                    <span className="callout-icon" onClick={(e) => openMenu(e, 'emoji', index)}>{block.icon}</span>
                  )}
                  
                  <EditableBlock
                    html={block.content}
                    className={`block-editable ${block.type === 'text' && !block.content ? 'is-empty' : ''} ${block.checked ? 'text-crossed' : ''}`}
                    placeholder={block.type === 'text' ? "Press '/' for commands" : `${block.type}...`}
                    onInput={(html, text) => handleInput(html, text, index)}
                    onKeyDown={(e) => handleKeyDown(e, index)}
                    onFocus={() => { if(selectedIds.size > 0) setSelectedIds(new Set()) }} 
                    blockRef={el => blockRefs.current[index] = el}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ================= МОДАЛЬНІ ВІКНА (МЕНЮ) ================= */}
      
      {(menuState.type === 'slash' || menuState.type === 'plus') && (
        <div className="popup-menu" style={{ top: menuState.y, left: menuState.x }} onClick={e => e.stopPropagation()}>
          <div className="popup-section-title">Add blocks</div>
          <button className="popup-item" onClick={() => executeAction('change_type', 'text')}><span className="item-icon">T</span> Text</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'h1')}><span className="item-icon">H1</span> Heading 1</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'h2')}><span className="item-icon">H2</span> Heading 2</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'h3')}><span className="item-icon">H3</span> Heading 3</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'todo')}><span className="item-icon">☑</span> To-do list</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'ul')}><span className="item-icon">•</span> Bulleted list</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'ol')}><span className="item-icon">1.</span> Numbered list</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'toggle')}><span className="item-icon">▶</span> Toggle list</button>
          <button className="popup-item" onClick={() => executeAction('change_type', 'callout')}><span className="item-icon">💡</span> Callout</button>
        </div>
      )}

      {menuState.type === 'options' && (
        <div className="popup-menu" style={{ top: menuState.y, left: menuState.x }} onClick={e => e.stopPropagation()}>
          {selectedIds.size === 0 && (
            <>
              <div className="popup-section-title">Text Style</div>
              <button className="popup-item" onClick={() => executeAction('toggle_bold')}>
                <span className="item-icon">B</span> {blocks[menuState.blockIndex]?.isBold ? 'Remove Bold' : 'Make Bold'}
              </button>
              <div className="popup-divider"></div>
            </>
          )}
          
          <div className="popup-section-title">Actions {selectedIds.size > 1 ? `(${selectedIds.size} items)` : ''}</div>
          <button className="popup-item" onClick={() => executeAction('duplicate')}><span className="item-icon">📋</span> Duplicate</button>
          <button className="popup-item" onClick={() => executeAction('delete')} style={{ color: '#d93025' }}><span className="item-icon">🗑️</span> Delete</button>
          <div className="popup-divider"></div>

          <div className="popup-section-title">Background Color</div>
          <button className="popup-item" onClick={() => executeAction('color', 'default')}><span className="item-icon">⚪</span> Default</button>
          <button className="popup-item" onClick={() => executeAction('color', 'gray')}><span className="item-icon">🔘</span> Gray background</button>
          <button className="popup-item" onClick={() => executeAction('color', 'blue')}><span className="item-icon">🔵</span> Blue background</button>
          <button className="popup-item" onClick={() => executeAction('color', 'green')}><span className="item-icon">🟢</span> Green background</button>
          <button className="popup-item" onClick={() => executeAction('color', 'red')}><span className="item-icon">🔴</span> Red background</button>
        </div>
      )}

      {menuState.type === 'emoji' && (
        <div className="popup-menu" style={{ top: menuState.y, left: menuState.x, flexDirection: 'row', flexWrap: 'wrap', width: '200px', padding: '10px' }} onClick={e => e.stopPropagation()}>
          {['💡', '🚀', '🔥', '📌', '✅', '❌', '⚠️', '📝', '🎯', '🎉', '🛠️', '💻'].map(emoji => (
            <span key={emoji} className="emoji-item" onClick={() => executeAction('icon', emoji)}>{emoji}</span>
          ))}
        </div>
      )}

    </div>
  );
}