import { ALLOWED_SUBTITLE_TAGS } from "@/constants";
import { useConfig } from "@/context/configContext";
import { VideoPlayerProps } from "@/types/player.types";
import formatTimestamp from "@/utils/formatTimestamp";
import { decodePlaylistName } from "@/utils/playlistName";
import { findSubtitle } from "@/utils/subtitleParser";
import RenderHtml from "@native-html/render";
import Slider from "@react-native-community/slider";
import { useEvent, useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  Captions,
  CaptionsOff,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Maximize,
  Minimize,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "lucide-react-native";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Feedback from "./Feedback";
import MediaNotification from "./notification/MediaNotification";
import QuickControl from "./quickControls/QuickControl";

const cleanUri = (uri: string) => {
  if (Platform.OS !== "web" || !uri) return;
  URL.revokeObjectURL(uri);
};

/**
 * Filters subtitle DOM nodes so only allowlisted formatting tags are rendered.
 *
 * @param node - Parsed DOM node from `@native-html/render`.
 * @returns `true` to drop the node and its subtree.
 */
/**
 * Computes responsive subtitle typography matching the player's breakpoints.
 *
 * @param width - Current viewport width in logical pixels.
 * @returns Font size and line height for subtitle text.
 */
const getSubtitleTextMetrics = (width: number) => {
  if (width >= 1024) return { fontSize: 22, lineHeight: 28 };
  if (width >= 768) return { fontSize: 18, lineHeight: 24 };
  if (width >= 640) return { fontSize: 14, lineHeight: 20 };
  return { fontSize: 12, lineHeight: 16 };
};

const ignoreDisallowedSubtitleNode = (node: { type?: string; name?: string }) =>
  node.type === "tag" &&
  !ALLOWED_SUBTITLE_TAGS.has((node.name ?? "").toLowerCase());

export default function VideoPlayer({
  video,
  playlistName = "",
  hasNext,
  hasPrev,
  next,
  prev,
  onBack,
  updateHistory,
}: VideoPlayerProps) {
  const player = useVideoPlayer(video.uri);

  const { config, saveConfig } = useConfig();
  const { width } = useWindowDimensions();

  const [showControls, setShowControls] = useState<boolean>(true);
  const [readyVideo, setReadyVideo] = useState<boolean>(false);
  const [subtitleEnabled, setSubtitleEnabled] = useState<boolean>(
    config.subtitle,
  );
  const [subtitle, setSubtitle] = useState<string>("");
  const [feedback, setFeedback] = useState<React.ReactNode | null>(null);
  const [timestamp, setTimestamp] = useState<number>(
    video.initialTimestamp || 0,
  );

  const videoRef = useRef<VideoView>(null);
  const initialLoad = useRef<boolean>(false);
  const timestampIntervalId = useRef<number | null>(null);
  const controlsVisibleTimeout = useRef<number | null>(null);

  const seeking = useRef<boolean>(false);
  const seekTimeoutId = useRef<number | null>(null);
  const accumulatedTimestamp = useRef<number>(video.initialTimestamp || 0);
  const seekBaseTimestamp = useRef<number>(video.initialTimestamp || 0);
  const subtitleIntervalId = useRef<number | null>(null);
  const feedbackTimeout = useRef<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [hoverPreview, setHoverPreview] = useState<{
    x: number;
    time: number;
    barWidth: number;
  } | null>(null);
  const [tooltipWidth, setTooltipWidth] = useState(48);
  const decodedPlaylist = useMemo(
    () => decodePlaylistName(playlistName),
    [playlistName],
  );
  const progress = useMemo(
    () => (player.duration > 0 ? (timestamp / player.duration) * 100 : 0),
    [timestamp, player.duration],
  );

  const handleProgressMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      if (Platform.OS !== "web" || !player.duration || player.duration <= 0) {
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawX = e.clientX - rect.left;
      const clampedX = Math.max(0, Math.min(rawX, rect.width));
      const ratio = clampedX / rect.width;
      setHoverPreview({
        x: clampedX,
        time: ratio * player.duration,
        barWidth: rect.width,
      });
    },
    [player.duration],
  );

  const handleProgressMouseLeave = useCallback(() => {
    setHoverPreview(null);
  }, []);

  const { isPlaying } = useEvent(player, "playingChange", {
    isPlaying: player.playing,
  });
  const { status } = useEvent(player, "statusChange", {
    status: player.status,
  });

  const triggerFeedback = (node: React.ReactNode, duration = 800) => {
    if (feedbackTimeout.current !== null) {
      clearTimeout(feedbackTimeout.current);
      feedbackTimeout.current = null;
    }
    setFeedback(node);
    feedbackTimeout.current = setTimeout(() => {
      setFeedback(null);
      feedbackTimeout.current = null;
    }, duration);
  };

  const handleControlToggle = (show?: boolean) => {
    if (controlsVisibleTimeout.current !== null) {
      clearTimeout(controlsVisibleTimeout.current);
      controlsVisibleTimeout.current = null;
    }

    const nextShow = typeof show === "boolean" ? show : !showControls;
    setShowControls(nextShow);
    if (nextShow && player.playing) {
      controlsVisibleTimeout.current = setTimeout(() => {
        setShowControls(false);
        controlsVisibleTimeout.current = null;
      }, 3000);
    }
  };

  const playPause = () => {
    if (!readyVideo) return;
    if (player.playing) {
      player.pause();
    } else {
      player.play();
    }

    const feedBackCom = player.playing ? (
      <Pause color="#fff" size={40} />
    ) : (
      <Play color="#fff" size={40} />
    );
    triggerFeedback(feedBackCom);
  };

  useEffect(() => {
    handleControlToggle(!isPlaying);
  }, [isPlaying]);

  const changeVideo = useCallback(
    (nextVideo: boolean = true) => {
      if (!readyVideo) return;
      if (nextVideo && !hasNext) return;
      if (!nextVideo && !hasPrev) return;

      setReadyVideo(false);
      let Icon: React.ReactNode;
      if (nextVideo) {
        Icon = <SkipForward color="#fff" size={40} />;
        next();
      } else {
        Icon = <SkipBack color="#fff" size={40} />;
        prev();
      }

      triggerFeedback(Icon);
    },
    [readyVideo, hasNext, hasPrev, next, prev],
  );

  const handlePlay = useCallback(() => {
    player.play();
  }, [player]);

  const handlePause = useCallback(() => {
    player.pause();
  }, [player]);

  const handleNext = useCallback(() => {
    changeVideo(true);
  }, [changeVideo]);

  const handlePrev = useCallback(() => {
    changeVideo(false);
  }, [changeVideo]);

  const toggleSubtitle = () => {
    if (!video.subtitle) return;
    const nextSubtitleEnabled = !subtitleEnabled;
    setSubtitleEnabled(nextSubtitleEnabled);
    saveConfig("subtitle", nextSubtitleEnabled);

    if (nextSubtitleEnabled) {
      triggerFeedback(<Captions color="#fff" fill="transparent" size={40} />);
    } else {
      setSubtitle("");
      triggerFeedback(
        <CaptionsOff color="#fff" fill="transparent" size={40} />,
      );
    }
  };

  const toggleFullscreen = () => {
    if (Platform.OS !== "web") return;

    // NOTE: this application only work on google-chrome so no need other browser support
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      document.documentElement.requestFullscreen();
    }
  };

  const updateSubtitle = useCallback(
    (timestamp: number) => {
      if (!video.subtitle || !player.playing) return;
      if (subtitleEnabled) {
        setSubtitle(findSubtitle(video.subtitle, timestamp + 0.3, 0.2));
      } else {
        setSubtitle("");
      }
    },
    [video.subtitle, player.playing, subtitleEnabled],
  );

  const updateTimestampStates = (newTimestamp: number) => {
    setTimestamp(newTimestamp);
    updateHistory(newTimestamp);
    if (!seeking.current) {
      accumulatedTimestamp.current = newTimestamp;
    }
  };

  // Double-tap and keypress timestamp change
  const seekTimestamp = (count: number, fwd: boolean = true) => {
    handleControlToggle(true);

    if (seekTimeoutId.current !== null) {
      clearTimeout(seekTimeoutId.current);
      seekTimeoutId.current = null;
    }

    if (!seeking.current) {
      seeking.current = true;
      seekBaseTimestamp.current = accumulatedTimestamp.current;
    }

    let newTimestamp: number;
    if (count === 0) {
      newTimestamp = 0;
    } else {
      if (fwd) {
        newTimestamp = Math.min(
          player.duration,
          accumulatedTimestamp.current + count,
        );
      } else {
        newTimestamp = Math.max(0, accumulatedTimestamp.current - count);
      }
    }

    accumulatedTimestamp.current = newTimestamp;
    updateTimestampStates(newTimestamp);

    if (count !== 0) {
      triggerFeedback(
        <SkipFeedback
          fwd={fwd}
          count={Math.abs(Math.floor(newTimestamp - seekBaseTimestamp.current))}
        />,
      );
    }

    seekTimeoutId.current = setTimeout(() => {
      seeking.current = false;
      player.currentTime = accumulatedTimestamp.current;
      handleControlToggle(false);
      seekTimeoutId.current = null;
    }, 500);
  };

  // slider timestamp change
  const onSlidingStart = () => {
    seeking.current = true;
    handleControlToggle(true);
  };

  const onSeekChange = (value: number) => {
    if (!readyVideo) return;
    seeking.current = true;
    const newTimestamp = (value / 100) * player.duration;
    setTimestamp(newTimestamp);
  };

  const onSeekComplete = (value: number) => {
    if (!readyVideo) return;
    const targetTimestamp = (value / 100) * player.duration;
    player.currentTime = targetTimestamp;
    seeking.current = false;
    accumulatedTimestamp.current = targetTimestamp;
    seekBaseTimestamp.current = targetTimestamp;
    updateTimestampStates(targetTimestamp);
  };

  useEventListener(player, "playToEnd", () => {
    if (hasNext) {
      changeVideo(true);
    } else {
      onBack();
    }
  });

  // fullscreen tracker
  useEffect(() => {
    if (Platform.OS !== "web") return;

    const handleFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement !== null);
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
    };
  }, []);

  // initial video load
  useEffect(() => {
    if (status === "readyToPlay" || player.status === "readyToPlay") {
      setReadyVideo(true);
      if (!initialLoad.current) {
        initialLoad.current = true;
        if (video.initialTimestamp > 0) {
          player.currentTime = video.initialTimestamp;
        }
        // delay autoplay video after initial load
        setTimeout(() => {
          player.play();
          triggerFeedback(<Play color="#fff" size={40} />);
        }, 500);
      }
    } else if (status === "loading" || status === "idle") {
      setReadyVideo(false);
    }
  }, [status, video.initialTimestamp]);

  // timestamp tracker
  useEffect(() => {
    if (isPlaying) {
      if (timestampIntervalId.current === null) {
        timestampIntervalId.current = setInterval(() => {
          if (!seeking.current) {
            updateTimestampStates(player.currentTime);
          }
        }, 1000);
      }

      if (subtitleEnabled && subtitleIntervalId.current === null) {
        subtitleIntervalId.current = setInterval(() => {
          if (!seeking.current) {
            updateSubtitle(player.currentTime);
          }
        }, 600);
      }
    } else {
      if (timestampIntervalId.current !== null) {
        clearInterval(timestampIntervalId.current);
        timestampIntervalId.current = null;
        if (!seeking.current) {
          updateTimestampStates(player.currentTime);
        }
      }

      if (subtitleIntervalId.current !== null) {
        clearInterval(subtitleIntervalId.current);
        subtitleIntervalId.current = null;
      }
    }

    return () => {
      if (timestampIntervalId.current !== null) {
        clearInterval(timestampIntervalId.current);
        timestampIntervalId.current = null;
      }
      if (subtitleIntervalId.current !== null) {
        clearInterval(subtitleIntervalId.current);
        subtitleIntervalId.current = null;
      }
    };
  }, [isPlaying, player, subtitleEnabled]);

  // uri and player playback cleanup
  useEffect(() => {
    return () => {
      cleanUri(video.uri);
      try {
        player.pause();
        player.release?.();
      } catch {
        // player might already be released
      }
    };
  }, [video.uri, player]);

  return (
    <View className="flex-1 w-full h-full bg-black justify-center relative outline-none focus:outline-none">
      <StatusBar hidden />

      <View className="w-full h-full flex-1 justify-center items-center relative">
        <VideoView
          ref={videoRef}
          style={styles.video}
          player={player}
          nativeControls={false}
          contentFit="contain"
          playsInline
          allowsPictureInPicture
          fullscreenOptions={{ enable: false }}
        />

        {readyVideo && (
          <View className="absolute inset-0 z-20">
            <QuickControl
              controlsVisible={showControls}
              onNext={changeVideo.bind(null, true)}
              onPrev={changeVideo.bind(null, false)}
              playPause={playPause}
              subtitleToggle={toggleSubtitle}
              updateTimestamp={seekTimestamp}
              toggleControls={handleControlToggle}
              closePlayer={onBack}
              toggleFullscreen={toggleFullscreen}
            />
          </View>
        )}

        {subtitle?.trim() ? (
          <View
            pointerEvents="none"
            className="absolute bottom-6 sm:bottom-12 md:bottom-20 lg:bottom-24 w-full px-4 items-center justify-center z-25"
          >
            <View className="max-w-[85%] sm:max-w-xl md:max-w-2xl lg:max-w-3xl bg-black/80 px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded">
              <RenderHtml
                source={{ html: subtitle.trim() }}
                contentWidth={width - 52}
                ignoreDomNode={ignoreDisallowedSubtitleNode}
                tagsStyles={{
                  body: {
                    ...styles.subtitleTag,
                    ...getSubtitleTextMetrics(width),
                  },
                }}
              />
            </View>
          </View>
        ) : null}

        {(!readyVideo || status === "loading") && (
          <View
            pointerEvents="none"
            className="absolute inset-0 flex justify-center items-center w-full h-full z-28"
          >
            <ActivityIndicator
              size="large"
              color="#fff"
              className="scale-150"
            />
          </View>
        )}

        <View
          pointerEvents={showControls ? "box-none" : "none"}
          className={`w-full h-full absolute top-0 left-0 right-0 items-center justify-between bg-black/30 z-30 ${
            showControls ? "opacity-100" : "opacity-0"
          }`}
        >
          {/* title & back - always accessible even when loading */}
          <View
            pointerEvents="auto"
            className="flex-row items-center justify-between w-full h-14 px-4 sm:px-6"
          >
            <Pressable
              onPress={onBack}
              hitSlop={12}
              className="w-10 h-10 items-center justify-center rounded-full active:bg-white/10"
            >
              <Text>
                <ChevronLeft color="#fff" size={28} />
              </Text>
            </Pressable>

            <Text
              className="flex-1 text-neutral-100 text-sm sm:text-base font-medium text-center tracking-wide px-2"
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {video.title}
            </Text>

            <View className="w-10" />
          </View>

          <View className="w-full flex-1 pointer-events-none" />

          {/* main controls */}
          {readyVideo && (
            <View
              pointerEvents="auto"
              className="w-full pb-4 pt-1 px-4 sm:px-8 gap-2"
            >
              {/* progress bar */}
              <View className="w-full flex-row items-center justify-between gap-3">
                <Text className="text-neutral-300 text-xs sm:text-sm font-medium min-w-[45px] text-right">
                  {formatTimestamp(timestamp)}
                </Text>
                <View
                  className="relative flex-1 justify-center"
                  {...(Platform.OS === "web"
                    ? ({
                        onMouseMove: handleProgressMouseMove,
                        onMouseLeave: handleProgressMouseLeave,
                      } as object)
                    : {})}
                >
                  {Platform.OS === "web" && hoverPreview !== null && !seeking.current && (
                    <View
                      pointerEvents="none"
                      onLayout={(e) => {
                        const nextWidth = e.nativeEvent.layout.width;
                        setTooltipWidth((prev) =>
                          prev === nextWidth ? prev : nextWidth,
                        );
                      }}
                      className="absolute bottom-7 px-2 py-0.5 rounded bg-black/85 border border-white/15"
                      style={{
                        left: Math.max(
                          0,
                          Math.min(
                            hoverPreview.x - tooltipWidth / 2,
                            hoverPreview.barWidth - tooltipWidth,
                          ),
                        ),
                      }}
                    >
                      <Text className="text-neutral-100 text-xs font-medium">
                        {formatTimestamp(hoverPreview.time)}
                      </Text>
                    </View>
                  )}
                  <Slider
                    style={{
                      flex: 1,
                      width: "100%",
                      height: 24,
                      cursor: "pointer",
                    }}
                    minimumValue={0}
                    maximumValue={100}
                    step={1}
                    value={progress}
                    onSlidingStart={onSlidingStart}
                    onValueChange={onSeekChange}
                    onSlidingComplete={onSeekComplete}
                    tapToSeek
                    minimumTrackTintColor="#3b82f6"
                    maximumTrackTintColor="#d5dbe8"
                    thumbTintColor="#60a5fa"
                    thumbSize={12}
                  />
                </View>
                <Text className="text-neutral-300 text-xs sm:text-sm font-medium min-w-[45px]">
                  {formatTimestamp(player.duration || 0)}
                </Text>
              </View>

              {/* controls buttons */}
              <View className="flex-row justify-between items-center px-2 sm:px-4">
                {/* Playback Controls */}
                <View className="flex-row items-center gap-3 sm:gap-5">
                  <Pressable
                    className="w-10 h-10 items-center justify-center rounded-full bg-white/10 active:bg-white/20 active:scale-95"
                    onPress={playPause}
                  >
                    <Text>
                      {isPlaying ? (
                        <Pause color="#fff" size={22} />
                      ) : (
                        <Play color="#fff" size={22} />
                      )}
                    </Text>
                  </Pressable>

                  <Pressable
                    className="w-9 h-9 items-center justify-center rounded-full active:bg-white/10 active:scale-95"
                    disabled={!hasPrev}
                    onPress={changeVideo.bind(null, false)}
                  >
                    <Text>
                      <SkipBack
                        color={hasPrev ? "#fff" : "#52525b"}
                        size={22}
                      />
                    </Text>
                  </Pressable>

                  <Pressable
                    className="w-9 h-9 items-center justify-center rounded-full active:bg-white/10 active:scale-95"
                    disabled={!hasNext}
                    onPress={changeVideo.bind(null, true)}
                  >
                    <Text>
                      <SkipForward
                        color={hasNext ? "#fff" : "#52525b"}
                        size={22}
                      />
                    </Text>
                  </Pressable>
                </View>

                {/* Utility Controls */}
                <View className="flex-row items-center gap-2 sm:gap-4">
                  <Pressable
                    disabled={video.subtitle === null}
                    onPress={toggleSubtitle}
                    className="w-9 h-9 items-center justify-center rounded-full active:bg-white/10 active:scale-95"
                  >
                    <Text>
                      {video.subtitle === null ? (
                        <CaptionsOff color="#52525b" size={22} />
                      ) : subtitleEnabled ? (
                        <Captions color="#60a5fa" size={22} />
                      ) : (
                        <CaptionsOff color="#fff" size={22} />
                      )}
                    </Text>
                  </Pressable>
                  {Platform.OS === "web" && (
                    <Pressable
                      onPress={toggleFullscreen}
                      className="w-9 h-9 items-center justify-center rounded-full active:bg-white/10 active:scale-95"
                    >
                      <Text>
                        {isFullscreen ? (
                          <Minimize color="#fff" size={22} />
                        ) : (
                          <Maximize color="#fff" size={22} />
                        )}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
          )}
        </View>

        <Feedback>{feedback}</Feedback>

        <MediaNotification
          videoTitle={video.title}
          playlistName={decodedPlaylist}
          isPlaying={isPlaying}
          hasPrev={hasPrev}
          hasNext={hasNext}
          onPlay={handlePlay}
          onPause={handlePause}
          onNext={handleNext}
          onPrev={handlePrev}
        />
      </View>
    </View>
  );
}

const SkipFeedback = ({ fwd, count }: { fwd: boolean; count: number }) => {
  return (
    <View className="flex-row justify-center items-center gap-1">
      {!fwd && <ChevronsLeft color="#fff" size={24} />}
      <Text className="text-white text-base font-bold">{count}s</Text>
      {fwd && <ChevronsRight color="#fff" size={24} />}
    </View>
  );
};

// Native css styles
const styles = StyleSheet.create({
  video: { width: "100%", height: "100%" }, // expo-video blank screen issue
  subtitleTag: {
    color: "white",
    fontWeight: "500",
    textAlign: "center",
    margin: 0,
  }, // html render
});
