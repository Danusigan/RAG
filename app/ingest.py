import os
import fitz
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_community.vectorstores import FAISS

def load_pdf(pdf_path):
    doc=fitz.open(pdf_path)
    full_text=""
    for page in doc:
        full_text+=page.get_text()
    return full_text

def split_text(text):
    splitter=RecursiveCharacterTextSplitter(
        chunk_size=500,
        chunk_overlap=50,
        separators=["\n\n", "\n", " ", "."]
    )
    chunks=splitter.split_text(text)
    return chunks

def create_vectorstore(chunks, save_path):
   print("Loading embedding model... (first time may take a minute)")
   embeddings = HuggingFaceEmbeddings(
        model_name="all-MiniLM-L6-v2"
    )
   print("Creating vectorstore...")
   vectorstore = FAISS.from_texts(chunks, embeddings)
   vectorstore.save_local(save_path)
   print(f"Vectorstore saved to: {save_path}")

if __name__ == "__main__":
    PDF_PATH = r"D:\ml projects\data\Artificial Neural Networks.pdf"
    VECTORSTORE_PATH = r"D:\ml projects\vectorstore"

    print("Step 1: Loading PDF...")
    text = load_pdf(PDF_PATH)
    print(f"Extracted {len(text)} characters from PDF")

    print("\nStep 2: Splitting into chunks...")
    chunks = split_text(text)
    print(f"Created {len(chunks)} chunks")

    print("\nStep 3: Creating embeddings and saving...")
    create_vectorstore(chunks, VECTORSTORE_PATH)

    print("\nDone! Your PDF is ready to be queried.")