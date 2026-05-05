import sys
import os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import shutil
import uvicorn
from contextlib import asynccontextmanager
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from ingest import load_pdf, split_text, create_vectorstore
from retriver import load_vectorstore, retrieve_chunks
from llm import load_llm, generate_answer

# Get the project root directory
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_PATH        = os.path.join(PROJECT_ROOT, "data")
VECTORSTORE_PATH = os.path.join(PROJECT_ROOT, "vectorstore")

# Create directories if they don't exist
os.makedirs(DATA_PATH, exist_ok=True)
os.makedirs(VECTORSTORE_PATH, exist_ok=True)

vectorstore       = None
tokenizer         = None
model             = None
current_filename  = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global vectorstore, tokenizer, model
    print("Server starting — loading models...")
    tokenizer, model = load_llm()
    if os.path.exists(VECTORSTORE_PATH):
        vectorstore = load_vectorstore(VECTORSTORE_PATH)
        print("Vectorstore loaded!")
    else:
        print("No vectorstore found — please upload a PDF first")
    yield


app = FastAPI(
    title="RAG Document QA System",
    description="Upload PDFs and ask questions about them",
    version="1.0.0",
    lifespan=lifespan
)

# Mount static files
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def root():
    """Serve the main page"""
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


class QuestionRequest(BaseModel):
    question: str


@app.get("/health")
def health_check():
    return {"status": "running", "message": "RAG API is live"}


@app.post("/upload")
async def upload_pdf(file: UploadFile = File(...)):
    global vectorstore, current_filename

    if not file.filename.endswith(".pdf"):
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are allowed"
        )

    save_path = os.path.join(DATA_PATH, file.filename)
    with open(save_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    print(f"PDF saved: {save_path}")
    print("Processing PDF...")

    text   = load_pdf(save_path)
    chunks = split_text(text)
    create_vectorstore(chunks, VECTORSTORE_PATH)
    vectorstore      = load_vectorstore(VECTORSTORE_PATH)
    current_filename = file.filename

    return JSONResponse(content={
        "message":        "PDF uploaded and processed successfully",
        "filename":       file.filename,
        "chunks_created": len(chunks)
    })


@app.post("/ask")
async def ask_question(request: QuestionRequest):
    global vectorstore, tokenizer, model

    if vectorstore is None:
        raise HTTPException(
            status_code=400,
            detail="No document uploaded yet. Please upload a PDF first."
        )

    if not request.question.strip():
        raise HTTPException(
            status_code=400,
            detail="Question cannot be empty"
        )

    chunks = retrieve_chunks(request.question, vectorstore)
    answer = generate_answer(request.question, chunks, tokenizer, model)

    sources = []
    for chunk in chunks:
        excerpt = chunk.strip()[:160]
        if len(chunk.strip()) > 160:
            excerpt += "…"
        sources.append(excerpt)

    return JSONResponse(content={
        "question":    request.question,
        "answer":      answer,
        "sources":     sources,
        "source_file": current_filename or "unknown"
    })


if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=False
    )