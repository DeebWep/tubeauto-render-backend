import express from "express";
import axios from "axios";
import dotenv from "dotenv";
import cors from "cors";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "10mb" }));

let savedScript = "";

function splitScript(text: string, maxChars: number = 5000): string[] {
  const parts: string[] = [];
  let currentStart = 0;

  while (currentStart < text.length) {
    let currentEnd = currentStart + maxChars;

    if (currentEnd >= text.length) {
      parts.push(text.slice(currentStart).trim());
      break;
    }

    const searchString = text.slice(currentStart, currentEnd);
    const sentenceMatches = Array.from(searchString.matchAll(/[.!?。！？](\s|$)/g));

    let lastSentenceEnd = -1;
    if (sentenceMatches.length > 0) {
      const lastMatch = sentenceMatches[sentenceMatches.length - 1];
      lastSentenceEnd = currentStart + lastMatch.index! + 1;
    }

    if (lastSentenceEnd > currentStart) {
      parts.push(text.slice(currentStart, lastSentenceEnd).trim());
      currentStart = lastSentenceEnd;
    } else {
      parts.push(text.slice(currentStart, currentEnd).trim());
      currentStart = currentEnd;
    }
  }

  return parts;
}

app.get("/", (_req, res) => {
  res.send("TubeAuto backend is running");
});

app.post("/api/save-script", async (req, res) => {
  try {
    const { content } = req.body;

    if (!content || typeof content !== "string") {
      return res.status(400).json({ error: "Content is required" });
    }

    savedScript = content;
    return res.json({ message: "Script saved successfully" });
  } catch {
    return res.status(500).json({ error: "Failed to save script" });
  }
});

app.post("/api/split-script", async (_req, res) => {
  try {
    if (!savedScript.trim()) {
      return res.status(400).json({ error: "No script saved yet" });
    }

    const parts = splitScript(savedScript);
    return res.json({ parts });
  } catch {
    return res.status(500).json({ error: "Failed to split script" });
  }
});

app.get("/api/pixabay/videos", async (req, res) => {
  try {
    const { q } = req.query;
    const apiKey = process.env.PIXABAY_API_KEY;

    if (!apiKey) {
      return res.status(400).json({ error: "Pixabay API key not configured" });
    }

    const response = await axios.get("https://pixabay.com/api/videos/", {
      params: {
        key: apiKey,
        q,
        safesearch: true,
        per_page: 50,
      },
    });

    const filteredHits = (response.data.hits || [])
      .filter((hit: any) => {
        const v = hit.videos;
        return [v.large, v.medium, v.small, v.tiny].some(
          (quality: any) =>
            quality && quality.width === 1920 && quality.height === 1080
        );
      })
      .map((hit: any) => ({
        ...hit,
        thumbnail_url: `https://i.vimeocdn.com/video/${hit.picture_id}_295x166.jpg`,
      }));

    return res.json({ ...response.data, hits: filteredHits });
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      return res
        .status(err.response?.status || 500)
        .json({ error: err.response?.data || "Pixabay API error" });
    }
    return res.status(500).json({ error: "Internal server error fetching videos" });
  }
});

app.get("/api/pexels/videos", async (req, res) => {
  try {
    const { q } = req.query;
    const apiKey = process.env.PEXELS_API_KEY;

    if (!apiKey) {
      return res.status(400).json({ error: "Pexels API key not configured" });
    }

    const response = await axios.get("https://api.pexels.com/videos/search", {
      headers: {
        Authorization: apiKey,
      },
      params: {
        query: q,
        per_page: 50,
        orientation: "landscape",
      },
    });

    const hits = (response.data.videos || []).map((video: any) => {
      const files = video.video_files || [];
      const sorted = [...files].sort(
        (a: any, b: any) => a.width * a.height - b.width * b.height
      );

      return {
        id: video.id,
        tags: q,
        thumbnail_url: video.image,
        tiny: sorted[0]
          ? {
              url: sorted[0].link,
              width: sorted[0].width,
              height: sorted[0].height,
            }
          : null,
        videos: {
          small: sorted[0]
            ? {
                url: sorted[0].link,
                width: sorted[0].width,
                height: sorted[0].height,
              }
            : null,
          medium: sorted[1]
            ? {
                url: sorted[1].link,
                width: sorted[1].width,
                height: sorted[1].height,
              }
            : null,
          large: sorted[2]
            ? {
                url: sorted[2].link,
                width: sorted[2].width,
                height: sorted[2].height,
              }
            : null,
        },
      };
    });

    return res.json({ hits });
  } catch (err: any) {
    if (axios.isAxiosError(err)) {
      return res
        .status(err.response?.status || 500)
        .json({ error: err.response?.data || "Pexels API error" });
    }
    return res.status(500).json({ error: "Internal server error fetching videos" });
  }
});

app.get("/api/proxy-download", async (req, res) => {
  try {
    const url = String(req.query.url || "");

    if (!url) {
      return res.status(400).json({ error: "url is required" });
    }

    const response = await axios.get(url, {
      responseType: "stream",
      timeout: 120000,
    });

    res.setHeader(
      "Content-Type",
      response.headers["content-type"] || "application/octet-stream"
    );

    response.data.pipe(res);
  } catch {
    return res.status(500).json({ error: "Download proxy failed" });
  }
});

app.listen(PORT, () => {
  console.log(`Backend running on port ${PORT}`);
});