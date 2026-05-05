import os
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_community.vectorstores import FAISS

def load_vectorstore(vectorstore_path):
    embeddings = HuggingFaceEmbeddings(
        model_name="all-MiniLM-L6-v2"
    )
    vectorstore = FAISS.load_local(vectorstore_path, embeddings,  allow_dangerous_deserialization=True)
    return vectorstore

def retrieve_chunks(question, vectorstore, k=3):
    results = vectorstore.similarity_search(question, k=k)
   
    chunks=[doc.page_content for doc in results]
    return chunks

if __name__ == "__main__":
    
     vectorstore_path = r"D:\ml projects\vectorstore"

     print("Loading vectorstore...")
     vs = load_vectorstore(vectorstore_path)
     print("Vectorstore loaded!")

     question = "What is backpropagation?"
     print(f"\nQuestion: {question}")
     print("\nSearching for relevant chunks...")

     chunks = retrieve_chunks(question, vs)

     print(f"\nTop {len(chunks)} relevant chunks found:\n")
     for i, chunk in enumerate(chunks):
        print(f"--- Chunk {i+1} ---")
        print(chunk)
        print()