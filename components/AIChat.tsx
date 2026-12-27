import { storeImage, storeImageSet } from '../src/domain/storeImages';
import { readStoreRoute } from '../src/domain/storeRoutes';

import React, { useState, useRef, useEffect } from 'react';
import { X, Send, Loader2, Move } from 'lucide-react';
import { ChatMessage, Product, Order } from '../types';
import { STORE_NAME, BOT_NAME, BOT_AVATAR_URL } from '../constants';
import { clampFloatingAssistantPosition, defaultFloatingAssistantPosition, type FloatingAssistantPosition } from '../src/domain/floatingAssistant';

interface AIChatProps {
  products: Product[];
  isOpen: boolean;
  onToggle: (isOpen: boolean) => void;
  userOrders?: Order[]; // Nova Prop para saber o histórico
}

const GREETINGS = [
  "Posso ajudar? 👋",
  "Olá! Alguma dúvida? 🤔",
  "Temos novidades! ✨",
  "Estou aqui! 🤖",
  "Stock nacional! 🇵🇹",
  "Fale comigo! 💬"
];

const ROFI_POSITION_KEY = 'allshop-rofi-position-v1';
const MOBILE_ROFI_SIZE = 64;
const DESKTOP_ROFI_SIZE = 112;
const PRODUCT_BAR_CLEARANCE = 112;

const viewport = () => ({
  width: typeof window === 'undefined' ? 390 : window.innerWidth,
  height: typeof window === 'undefined' ? 844 : window.innerHeight,
});

const rofiSize = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches
  ? DESKTOP_ROFI_SIZE
  : MOBILE_ROFI_SIZE;

const productBarClearance = () => typeof window !== 'undefined'
  && window.innerWidth < 768
  && /^#\/?product\//.test(readStoreRoute(window.location))
    ? PRODUCT_BAR_CLEARANCE
    : 8;

const readSavedPosition = (): FloatingAssistantPosition | null => {
  if (typeof window === 'undefined') return null;
  try {
    const saved = JSON.parse(window.localStorage.getItem(ROFI_POSITION_KEY) ?? 'null') as Partial<FloatingAssistantPosition> | null;
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return { x: Number(saved.x), y: Number(saved.y) };
  } catch { /* Uma posição antiga inválida não deve impedir a abertura da loja. */ }
  return null;
};

const savePosition = (position: FloatingAssistantPosition) => {
  try { window.localStorage.setItem(ROFI_POSITION_KEY, JSON.stringify(position)); }
  catch { /* O modo privado pode impedir armazenamento; arrastar continua a funcionar. */ }
};

const AIChat: React.FC<AIChatProps> = ({ isOpen, onToggle }) => {
  const initialPlacement = useRef<{ position: FloatingAssistantPosition; customized: boolean } | null>(null);
  if (!initialPlacement.current) {
    const saved = readSavedPosition();
    const size = rofiSize();
    initialPlacement.current = {
      position: saved
        ? clampFloatingAssistantPosition(saved, viewport(), size)
        : defaultFloatingAssistantPosition(viewport(), size, productBarClearance()),
      customized: Boolean(saved),
    };
  }
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: `Olá! Sou a ${BOT_NAME}, a assistente virtual da ${STORE_NAME}. 😊\nPosso ajudar a encontrar o produto ideal ou resolver problemas técnicos?`,
      timestamp: new Date()
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [greeting, setGreeting] = useState(GREETINGS[0]);
  const [rofiPosition, setRofiPosition] = useState<FloatingAssistantPosition>(initialPlacement.current.position);
  const [isDraggingRofi, setIsDraggingRofi] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const hasCustomRofiPosition = useRef(initialPlacement.current.customized);
  const suppressRofiClick = useRef(false);
  const rofiDrag = useRef<{
    pointerId: number;
    pointerX: number;
    pointerY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) scrollToBottom();
    // Mudar a saudação aleatoriamente quando o chat fecha/abre
    if (!isOpen) {
        setGreeting(GREETINGS[Math.floor(Math.random() * GREETINGS.length)]);
    }
  }, [messages, isOpen]);

  useEffect(() => {
    const placeRofi = () => {
      const size = rofiSize();
      setRofiPosition((current) => hasCustomRofiPosition.current
        ? clampFloatingAssistantPosition(current, viewport(), size)
        : defaultFloatingAssistantPosition(viewport(), size, productBarClearance()));
    };
    window.addEventListener('resize', placeRofi);
    window.addEventListener('hashchange', placeRofi);
    window.addEventListener('popstate', placeRofi);
    window.visualViewport?.addEventListener('resize', placeRofi);
    return () => {
      window.removeEventListener('resize', placeRofi);
      window.removeEventListener('hashchange', placeRofi);
      window.removeEventListener('popstate', placeRofi);
      window.visualViewport?.removeEventListener('resize', placeRofi);
    };
  }, []);

  const rofiPositionAtPointer = (clientX: number, clientY: number) => {
    const drag = rofiDrag.current;
    if (!drag) return rofiPosition;
    return clampFloatingAssistantPosition({
      x: drag.originX + clientX - drag.pointerX,
      y: drag.originY + clientY - drag.pointerY,
    }, viewport(), rofiSize());
  };

  const startRofiDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    rofiDrag.current = {
      pointerId: event.pointerId,
      pointerX: event.clientX,
      pointerY: event.clientY,
      originX: rofiPosition.x,
      originY: rofiPosition.y,
      moved: false,
    };
    setIsDraggingRofi(true);
  };

  const moveRofi = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = rofiDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.pointerX, event.clientY - drag.pointerY) > 5) drag.moved = true;
    if (!drag.moved) return;
    event.preventDefault();
    setRofiPosition(rofiPositionAtPointer(event.clientX, event.clientY));
  };

  const finishRofiDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = rofiDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const finalPosition = rofiPositionAtPointer(event.clientX, event.clientY);
    suppressRofiClick.current = drag.moved;
    if (drag.moved) {
      hasCustomRofiPosition.current = true;
      setRofiPosition(finalPosition);
      savePosition(finalPosition);
    }
    rofiDrag.current = null;
    setIsDraggingRofi(false);
  };

  const cancelRofiDrag = () => {
    suppressRofiClick.current = Boolean(rofiDrag.current?.moved);
    rofiDrag.current = null;
    setIsDraggingRofi(false);
  };

  const openRofi = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (suppressRofiClick.current) {
      suppressRofiClick.current = false;
      event.preventDefault();
      return;
    }
    onToggle(true);
  };

  // Efeito para resetar a sessão se o utilizador fizer login/logout (número de encomendas muda)
  // Isto garante que a IA recebe o contexto novo (com ou sem encomendas)
  /* useEffect(() => {
      resetChatSession();
      // Opcional: Limpar mensagens antigas se mudar de utilizador drasticamente, 
      // mas por agora mantemos o histórico visual para UX suave.
  }, [userOrders.length]); */


  const handleSendMessage = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!inputText.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: 'user',
      text: inputText,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMsg]);
    setInputText('');
    setIsLoading(true);

    try {
      const history = messages
        .slice(-6)
        .filter((message) => message.id !== 'welcome')
        .map((message) => ({ role: message.role, text: message.text }));

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg.text, history })
      });

      const data = await response.json().catch(() => ({}));
      const responseText = response.ok && typeof data.reply === 'string'
        ? data.reply
        : (data.error || 'A assistente está temporariamente indisponível. Tente novamente mais tarde.');
      
      const botMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        role: 'model',
        text: responseText,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, botMsg]);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {/* Botão Flutuante (Silhueta Grande) com Container para Hover */}
      {!isOpen && (
        <div
          className={`fixed z-30 group h-16 w-16 sm:h-28 sm:w-28 ${isDraggingRofi ? 'cursor-grabbing' : 'cursor-grab'}`}
          style={{ left: rofiPosition.x, top: rofiPosition.y }}
        >
            
            {/* Balão de Fala (Aparece no Hover) */}
            <div className="absolute bottom-full right-5 mb-2 w-max max-w-[150px] bg-white px-4 py-2 rounded-2xl rounded-br-none shadow-xl border border-gray-100 text-sm font-bold text-gray-700 opacity-0 group-hover:opacity-100 transform translate-y-4 group-hover:translate-y-0 transition-all duration-300 pointer-events-none text-center">
                {greeting}
                {/* Triângulo do balão */}
                <div className="absolute -bottom-1.5 right-0 w-3 h-3 bg-white transform rotate-45 border-b border-r border-gray-100"></div>
            </div>

            <div className="relative w-full h-full flex items-center justify-center">
                {/* Efeito de Aura/Glow atrás - Pointer Events None para não ser clicável */}
                <div className="absolute inset-0 bg-blue-400/20 rounded-full blur-xl scale-75 group-hover:scale-100 transition-transform duration-500 animate-pulse pointer-events-none"></div>
                
                {/* Botão Invisível (Hitbox Reduzida) - Centralizado e menor que a imagem */}
                <button
                  type="button"
                  onClick={openRofi}
                  onPointerDown={startRofiDrag}
                  onPointerMove={moveRofi}
                  onPointerUp={finishRofiDrag}
                  onPointerCancel={cancelRofiDrag}
                  className="absolute inset-0 rounded-full z-20 cursor-inherit outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 touch-none select-none"
                  aria-label={`Abrir chat com ${BOT_NAME}. Segure e arraste para mover.`}
                  title="Segure e arraste para mover"
                >
                  <span className="absolute left-0 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white shadow sm:h-6 sm:w-6" aria-hidden="true"><Move size={12} /></span>
                </button>

                {/* Imagem Visual (Não clicável, passa o clique para o botão se estiver por baixo, mas aqui o botão está por cima) */}
                <img 
                  src={storeImage(BOT_AVATAR_URL)} loading="lazy" decoding="async"
                  alt={BOT_NAME} 
                  className="w-full h-full object-contain drop-shadow-2xl filter relative z-10 pointer-events-none transition-transform duration-300 group-hover:scale-110" 
                />
            </div>
        </div>
      )}

      {/* Janela do Chat */}
      {isOpen && (
        <div className="fixed bottom-6 right-6 z-50 w-full max-w-[350px] sm:w-96 bg-white rounded-2xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col h-[500px] animate-fade-in-up mb-[env(safe-area-inset-bottom)]">
          
          {/* Header */}
          <div className="bg-primary p-4 flex items-center justify-between text-white relative overflow-hidden">
            <div className="flex items-center gap-2 relative z-10">
              {/* Avatar no Header (Silhueta Média) */}
              <div className="w-14 h-14 flex items-center justify-center -my-2">
                <img 
                    src={storeImage(BOT_AVATAR_URL)} loading="lazy" decoding="async"
                    alt={BOT_NAME} 
                    className="w-full h-full object-contain drop-shadow-lg"
                />
              </div>
              <div>
                <h3 className="font-bold text-sm">{BOT_NAME}</h3>
                <span className="text-xs text-blue-100 flex items-center gap-1">
                  <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
                  Online
                </span>
              </div>
            </div>
            <button 
              onClick={() => onToggle(false)}
              className="text-white/80 hover:text-white hover:bg-white/10 p-1 rounded transition-colors z-10"
            >
              <X size={20} />
            </button>
            
            {/* Decoração de fundo */}
            <div className="absolute -left-4 -bottom-4 w-24 h-24 bg-white/10 rounded-full blur-xl pointer-events-none"></div>
          </div>

          {/* Área de Mensagens */}
          <div className="flex-1 overflow-y-auto p-4 bg-gray-50 space-y-4">
            {messages.map((msg) => (
              <div 
                key={msg.id} 
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start items-end gap-1'}`}
              >
                {/* Avatar nas Mensagens (AUMENTADO) */}
                {msg.role === 'model' && (
                    <div className="w-12 h-12 flex-shrink-0 flex items-end -mb-1">
                        <img 
                            src={storeImage(BOT_AVATAR_URL)} loading="lazy" decoding="async"
                            alt="Bot" 
                            className="w-full h-full object-contain drop-shadow-sm transform scale-110 origin-bottom-left" 
                        />
                    </div>
                )}

                <div 
                  className={`max-w-[80%] p-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user' 
                      ? 'bg-primary text-white rounded-br-none' 
                      : 'bg-white text-gray-800 border border-gray-200 rounded-bl-none shadow-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}
            
            {/* Indicador de Loading (AUMENTADO TAMBÉM) */}
            {isLoading && (
              <div className="flex justify-start items-end gap-1">
                 <div className="w-12 h-12 flex-shrink-0 flex items-end -mb-1">
                    <img src={storeImage(BOT_AVATAR_URL)} loading="lazy" decoding="async" alt="Bot" className="w-full h-full object-contain drop-shadow-sm transform scale-110 origin-bottom-left" />
                </div>
                <div className="bg-white border border-gray-200 p-3 rounded-2xl rounded-bl-none shadow-sm">
                  <Loader2 size={20} className="animate-spin text-primary" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Área de Input */}
          <form onSubmit={handleSendMessage} className="p-3 bg-white border-t border-gray-100 flex gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Digite sua dúvida..."
              className="flex-1 bg-gray-100 border-0 rounded-full px-4 py-2 text-sm focus:ring-2 focus:ring-primary focus:bg-white transition-all outline-none"
            />
            <button 
              type="submit"
              disabled={isLoading || !inputText.trim()}
              className="bg-primary text-white p-2 rounded-full hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
    </>
  );
};

export default AIChat;
