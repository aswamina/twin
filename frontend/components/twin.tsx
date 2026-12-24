'use client';

import { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import { Send, Bot, User } from 'lucide-react';
import {
    ACCEPTED_TYPES,
    removeVisitorAvatar,
    uploadVisitorAvatar,
    useVisitorAvatar,
} from '@/components/visitor-avatar';

// Inlined at build time: `next dev` uses localhost, `next build` reads .env.production
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8000';

interface Message {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    timestamp: Date;
}

export default function Twin() {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [sessionId, setSessionId] = useState<string>('');
    const [hasAvatar, setHasAvatar] = useState(false);
    const [avatarError, setAvatarError] = useState('');
    const visitorAvatar = useVisitorAvatar();
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    // The input is disabled while waiting for a reply, which drops the focus.
    // Focus it on page load and each time it is enabled again.
    useEffect(() => {
        if (!isLoading) inputRef.current?.focus();
    }, [isLoading]);

    // Use public/avatar.png for the twin if it exists, otherwise keep the robot icon
    useEffect(() => {
        fetch('/avatar.png', { method: 'HEAD' })
            .then(res => setHasAvatar(res.ok))
            .catch(() => setHasAvatar(false));
    }, []);

    const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // So that picking the same file again still counts as a change
        if (!file) return;

        try {
            await uploadVisitorAvatar(file);
            setAvatarError('');
        } catch (error) {
            setAvatarError((error as Error).message);
        }
        inputRef.current?.focus();
    };

    const sendMessage = async () => {
        if (!input.trim() || isLoading) return;

        const userMessage: Message = {
            id: Date.now().toString(),
            role: 'user',
            content: input,
            timestamp: new Date(),
        };

        setMessages(prev => [...prev, userMessage]);
        setInput('');
        setIsLoading(true);

        try {
            const response = await fetch(`${API_URL}/chat`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    message: input,
                    session_id: sessionId || undefined,
                }),
            });

            if (!response.ok) throw new Error('Failed to send message');

            const data = await response.json();

            if (!sessionId) {
                setSessionId(data.session_id);
            }

            const assistantMessage: Message = {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                content: data.response,
                timestamp: new Date(),
            };

            setMessages(prev => [...prev, assistantMessage]);
        } catch (error) {
            console.error('Error:', error);
            // Add error message
            const errorMessage: Message = {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                content: 'Sorry, I encountered an error. Please try again.',
                timestamp: new Date(),
            };
            setMessages(prev => [...prev, errorMessage]);
        } finally {
            setIsLoading(false);
        }
    };

    const handleKeyPress = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    };

    const botAvatar = hasAvatar ? (
        <Image
            src="/avatar.png"
            alt="Digital Twin Avatar"
            width={32}
            height={32}
            className="w-8 h-8 rounded-full object-cover border border-slate-300"
        />
    ) : (
        <div className="w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center">
            <Bot className="w-5 h-5 text-white" />
        </div>
    );

    const visitorPicture = visitorAvatar ? (
        <Image
            src={visitorAvatar}
            alt="Your picture"
            width={32}
            height={32}
            className="w-8 h-8 rounded-full object-cover border border-gray-300"
        />
    ) : (
        <div className="w-8 h-8 bg-gray-600 rounded-full flex items-center justify-center">
            <User className="w-5 h-5 text-white" />
        </div>
    );

    return (
        <div className="flex flex-col h-full bg-gray-50 rounded-lg shadow-lg">
            {/* Header */}
            <div className="bg-gradient-to-r from-slate-700 to-slate-800 text-white p-4 rounded-t-lg">
                <div className="flex items-center justify-between gap-4">
                    <div>
                        <h2 className="text-xl font-semibold flex items-center gap-2">
                            <Bot className="w-6 h-6" />
                            AI Digital Twin
                        </h2>
                        <p className="text-sm text-slate-300 mt-1">Ask about my career</p>
                    </div>

                    {/* The visitor's picture */}
                    <div className="flex shrink-0 items-center gap-3">
                        <button
                            type="button"
                            onClick={visitorAvatar ? removeVisitorAvatar : () => fileInputRef.current?.click()}
                            className="text-xs text-slate-300 hover:text-white underline cursor-pointer"
                        >
                            {visitorAvatar ? 'Remove' : 'Add photo'}
                        </button>
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            aria-label={visitorAvatar ? 'Change your picture' : 'Upload your picture'}
                            title={visitorAvatar ? 'Change your picture' : 'Upload your picture'}
                            className="rounded-full cursor-pointer ring-2 ring-slate-500 hover:ring-white focus:outline-none focus-visible:ring-white transition-shadow"
                        >
                            {visitorPicture}
                        </button>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept={ACCEPTED_TYPES.join(',')}
                            onChange={handleAvatarChange}
                            className="hidden"
                        />
                    </div>
                </div>
                {avatarError && (
                    <p role="alert" className="text-sm text-amber-300 mt-2">{avatarError}</p>
                )}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 && (
                    <div className="text-center text-gray-500 mt-8">
                        {hasAvatar ? (
                            <Image
                                src="/avatar.png"
                                alt="Digital Twin Avatar"
                                width={80}
                                height={80}
                                className="w-20 h-20 rounded-full object-cover mx-auto mb-3 border-2 border-gray-300"
                            />
                        ) : (
                            <Bot className="w-12 h-12 mx-auto mb-3 text-gray-400" />
                        )}
                        <p>Hello! I&apos;m Anand&apos;s Digital Twin.</p>
                        <p className="text-sm mt-2">Ask me about my experience, skills or projects.</p>
                    </div>
                )}

                {messages.map((message) => (
                    <div
                        key={message.id}
                        className={`flex gap-3 ${
                            message.role === 'user' ? 'justify-end' : 'justify-start'
                        }`}
                    >
                        {message.role === 'assistant' && (
                            <div className="flex-shrink-0">{botAvatar}</div>
                        )}

                        <div
                            className={`max-w-[70%] rounded-lg p-3 ${
                                message.role === 'user'
                                    ? 'bg-slate-700 text-white'
                                    : 'bg-white border border-gray-200 text-gray-800'
                            }`}
                        >
                            <p className="whitespace-pre-wrap">{message.content}</p>
                            <p
                                className={`text-xs mt-1 ${
                                    message.role === 'user' ? 'text-slate-300' : 'text-gray-500'
                                }`}
                            >
                                {message.timestamp.toLocaleTimeString()}
                            </p>
                        </div>

                        {message.role === 'user' && (
                            <div className="flex-shrink-0">{visitorPicture}</div>
                        )}
                    </div>
                ))}

                {isLoading && (
                    <div className="flex gap-3 justify-start">
                        <div className="flex-shrink-0">{botAvatar}</div>
                        <div className="bg-white border border-gray-200 rounded-lg p-3">
                            <div className="flex space-x-2">
                                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
                                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-100" />
                                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce delay-200" />
                            </div>
                        </div>
                    </div>
                )}

                <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="border-t border-gray-200 p-4 bg-white rounded-b-lg">
                <div className="flex gap-2">
                    <input
                        ref={inputRef}
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        onKeyDown={handleKeyPress}
                        placeholder="Type your message..."
                        className="flex-1 min-w-0 px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-600 focus:border-transparent text-gray-800"
                        disabled={isLoading}
                    />
                    <button
                        onClick={sendMessage}
                        disabled={!input.trim() || isLoading}
                        className="px-4 py-2 bg-slate-700 text-white rounded-lg hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                        <Send className="w-5 h-5" />
                    </button>
                </div>
            </div>
        </div>
    );
}
