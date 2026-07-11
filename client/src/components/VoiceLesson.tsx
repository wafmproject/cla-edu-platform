import { useState, useEffect, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Volume2, VolumeX, Mic, MicOff, Play, Pause } from "lucide-react";
import { trpc } from "@/lib/trpc";

interface VoiceLessonProps {
  text: string;
  title: string;
  autoPlay?: boolean;
  onEnd?: () => void;
}

export default function VoiceLesson({ text, title, autoPlay = false, onEnd }: VoiceLessonProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [rate, setRate] = useState(1);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsMutation = trpc.tts.generate.useMutation();

  useEffect(() => {
    if (autoPlay && "speechSynthesis" in window) {
      speak();
    }
    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [autoPlay]);

  const speakWithBrowserFallback = () => {
    if (!("speechSynthesis" in window)) {
      alert("Text-to-speech is not supported in this browser");
      return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    utterance.pitch = 1;
    utterance.volume = 1;

    utterance.onstart = () => {
      setIsSpeaking(true);
      setIsPaused(false);
    };

    utterance.onend = () => {
      setIsSpeaking(false);
      setIsPaused(false);
      onEnd?.();
    };

    utterance.onerror = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };

    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
  };

  const speak = async () => {
    // Try Fish Audio (natural voice, via our own backend) first; fall back to
    // the browser's built-in speechSynthesis if it's unavailable, unconfigured,
    // or the request fails for any reason.
    setIsLoadingAudio(true);
    try {
      const result = await ttsMutation.mutateAsync({ text, speed: rate });

      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = result.audioData; // data: URL, no object-URL bookkeeping needed
      audio.playbackRate = 1; // speed is already applied server-side

      audio.onplay = () => {
        setIsSpeaking(true);
        setIsPaused(false);
      };
      audio.onended = () => {
        setIsSpeaking(false);
        setIsPaused(false);
        onEnd?.();
      };
      audio.onerror = () => {
        setIsSpeaking(false);
        setIsPaused(false);
      };

      await audio.play();
    } catch (err) {
      console.warn("[VoiceLesson] Fish Audio TTS unavailable, falling back to browser speech:", err);
      speakWithBrowserFallback();
    } finally {
      setIsLoadingAudio(false);
    }
  };

  const pause = () => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setIsPaused(true);
      return;
    }
    if (audioRef.current && audioRef.current.paused && isPaused) {
      audioRef.current.play();
      setIsPaused(false);
      return;
    }
    if ("speechSynthesis" in window) {
      if (isPaused) {
        window.speechSynthesis.resume();
        setIsPaused(false);
      } else {
        window.speechSynthesis.pause();
        setIsPaused(true);
      }
    }
  };

  const stop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setIsPaused(false);
  };

  useEffect(() => {
    return () => {
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    };
  }, []);

  const startListening = () => {
    if (!("webkitSpeechRecognition" in window) && !("SpeechRecognition" in window)) {
      alert("Speech recognition is not supported in this browser");
      return;
    }

    const SpeechRecognition = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      let finalTranscript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        }
      }
      if (finalTranscript) {
        setTranscript((prev) => prev + " " + finalTranscript);
      }
    };

    recognition.onerror = (event: any) => {
      console.error("Speech recognition error:", event.error);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.start();
  };

  const stopListening = () => {
    setIsListening(false);
  };

  return (
    <Card className="w-full">
      <CardContent className="pt-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="gap-1">
                <Volume2 className="w-3 h-3" />
                Voice Lesson
              </Badge>
              <span className="text-sm text-slate-600">{title}</span>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-500">Speed:</label>
              <select
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="text-sm border border-slate-200 rounded px-2 py-1"
              >
                <option value="0.5">0.5x</option>
                <option value="0.75">0.75x</option>
                <option value="1">1x</option>
                <option value="1.25">1.25x</option>
                <option value="1.5">1.5x</option>
              </select>
            </div>
          </div>

          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
            <p className="text-sm text-slate-700 leading-relaxed">{text}</p>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={isSpeaking ? "default" : "outline"}
                onClick={isSpeaking ? stop : speak}
                disabled={isLoadingAudio}
                className="gap-2"
              >
                {isLoadingAudio ? (
                  "Loading..."
                ) : isSpeaking ? (
                  <>
                    <Pause className="w-4 h-4" />
                    {isPaused ? "Resume" : "Pause"}
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    Play Audio
                  </>
                )}
              </Button>

              {isSpeaking && (
                <Button size="sm" variant="ghost" onClick={stop}>
                  <VolumeX className="w-4 h-4" />
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={isListening ? "destructive" : "outline"}
                onClick={isListening ? stopListening : startListening}
                className="gap-2"
              >
                {isListening ? (
                  <>
                    <MicOff className="w-4 h-4" />
                    Stop Listening
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    Voice Input
                  </>
                )}
              </Button>
            </div>
          </div>

          {isListening && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-xs text-blue-600 font-medium mb-1">Listening...</p>
              <p className="text-sm text-blue-800">{transcript || "Say something..."}</p>
            </div>
          )}

          <p className="text-xs text-slate-500 text-center">
            Use voice input to navigate lessons or ask questions hands-free
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
