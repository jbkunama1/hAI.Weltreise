import { useCallback, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { translateErrorToast } from '../i18n';
import type {
  AddBotPayload,
  BasicAck,
  ClientActionEnvelope,
  ClientToServerEvents,
  GameOverPayload,
  LobbyState,
  QuizAnswerPayload,
  RoomCreateAck,
  RoomJoinAck,
  RoomJoinPayload,
  RoomSettingsPatch,
  ServerStatePrivatePayload,
  ServerStatePublicPayload,
  ServerToClientEvents,
  TurnNotifyPayload,
} from '../../shared/multiplayer';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function useMultiplayerSocket() {
  const socketRef = useRef<TypedSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [publicState, setPublicState] = useState<ServerStatePublicPayload | null>(null);
  const [privateState, setPrivateState] = useState<ServerStatePrivatePayload | null>(null);
  const [turnNotify, setTurnNotify] = useState<TurnNotifyPayload | null>(null);
  const [gameOver, setGameOver] = useState<GameOverPayload | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast({ id: Date.now(), message });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3400);
  }, []);

  useEffect(() => {
    const socket: TypedSocket = io({
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 600,
      reconnectionDelayMax: 4000,
    });
    socketRef.current = socket;

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);
    const onLobby = (next: LobbyState) => setLobby(next);
    const onPublic = (next: ServerStatePublicPayload) => {
      setPublicState(next);
      if (next.winnerId === null) {
        setGameOver(null);
      }
    };
    const onPrivate = (next: ServerStatePrivatePayload) => setPrivateState(next);
    const onTurn = (next: TurnNotifyPayload) => setTurnNotify(next);
    const onGameOver = (next: GameOverPayload) => setGameOver(next);
    const onToast = (payload: { message: string }) => {
      if (payload?.message) showToast(translateErrorToast(payload.message));
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('lobby:update', onLobby);
    socket.on('state:public', onPublic);
    socket.on('state:private', onPrivate);
    socket.on('turn:notify', onTurn);
    socket.on('game:over', onGameOver);
    socket.on('error:toast', onToast);

    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('lobby:update', onLobby);
      socket.off('state:public', onPublic);
      socket.off('state:private', onPrivate);
      socket.off('turn:notify', onTurn);
      socket.off('game:over', onGameOver);
      socket.off('error:toast', onToast);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [showToast]);

  const createRoom = useCallback((settings?: RoomSettingsPatch): Promise<RoomCreateAck> => {
    return new Promise((resolve) => {
      const s = socketRef.current;
      if (!s) {
        resolve({ ok: false, error: 'Keine Serververbindung.' });
        return;
      }
      s.emit('room:create', settings, (res) => {
        if (res.ok && res.lobby) setLobby(res.lobby);
        resolve(res);
      });
    });
  }, []);

  const joinRoom = useCallback((payload: RoomJoinPayload): Promise<RoomJoinAck> => {
    return new Promise((resolve) => {
      const s = socketRef.current;
      if (!s) {
        resolve({ ok: false, error: 'Keine Serververbindung.' });
        return;
      }
      s.emit('room:join', payload, (res) => {
        if (res.ok && res.lobby) setLobby(res.lobby);
        resolve(res);
      });
    });
  }, []);

  const addBot = useCallback((payload: AddBotPayload): Promise<BasicAck> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('room:addBot', payload, (res) => resolve(res));
    });
  }, []);

  const removePlayer = useCallback((slotId: string): Promise<BasicAck> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('room:removePlayer', { slotId }, (res) => resolve(res));
    });
  }, []);

  const updateSettings = useCallback((patch: RoomSettingsPatch): Promise<BasicAck> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('room:updateSettings', patch, (res) => resolve(res));
    });
  }, []);

  const startDemo = useCallback((): Promise<BasicAck> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('room:startDemo', (res) => resolve(res));
    });
  }, []);

  const startGame = useCallback((): Promise<BasicAck> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('game:start', (res) => resolve(res));
    });
  }, []);

  const restartGame = useCallback((): Promise<BasicAck> => {
    return new Promise((resolve) => {
      setGameOver(null);
      socketRef.current?.emit('game:restart', (res) => resolve(res));
    });
  }, []);

  const sendAction = useCallback((envelope: ClientActionEnvelope): Promise<BasicAck> => {
    return new Promise((resolve) => {
      const s = socketRef.current;
      if (!s) {
        resolve({ ok: false, error: 'Keine Serververbindung.' });
        return;
      }
      s.emit('action', envelope, (res) => resolve(res));
    });
  }, []);

  const answerQuiz = useCallback(
    (payload: QuizAnswerPayload): Promise<BasicAck> => {
      return new Promise((resolve) => {
        const s = socketRef.current;
        if (!s) {
          resolve({ ok: false, error: 'Keine Serververbindung.' });
          return;
        }
        s.emit('quiz:answer', payload, (res) => resolve(res));
      });
    },
    []
  );

  const leaveRoom = useCallback((): Promise<BasicAck> => {
    return new Promise((resolve) => {
      const s = socketRef.current;
      setLobby(null);
      setPublicState(null);
      setPrivateState(null);
      setTurnNotify(null);
      setGameOver(null);
      if (!s) {
        resolve({ ok: true });
        return;
      }
      s.emit('room:leave', (res) => resolve(res));
    });
  }, []);

  return {
    connected,
    lobby,
    publicState,
    privateState,
    turnNotify,
    gameOver,
    toast,
    showToast,
    createRoom,
    joinRoom,
    addBot,
    removePlayer,
    updateSettings,
    startDemo,
    startGame,
    restartGame,
    sendAction,
    answerQuiz,
    leaveRoom,
  };
}
