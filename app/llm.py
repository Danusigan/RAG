import torch
import sys
import os

os.environ.setdefault("HF_HUB_OFFLINE", "1")

from transformers import AutoTokenizer, AutoModelForSeq2SeqLM


def load_llm():
    model_name = "google/flan-t5-base"

    print(f"Loading tokenizer for {model_name}...")
    tokenizer = AutoTokenizer.from_pretrained(model_name, local_files_only=True)

    print(f"Loading model {model_name}...")
    model = AutoModelForSeq2SeqLM.from_pretrained(
        model_name,
        dtype=torch.float32,
        local_files_only=True,
    )
    model.eval()

    print("LLM ready!")
    return tokenizer, model


def build_prompt(question, chunks):
    context = "\n\n".join(chunks)
    prompt = f"""You are a helpful assistant. Use the context below to answer the question. If the answer is not in the context, say I don't know based on the provided document.

Context:
{context}

Question:
{question}

Answer:"""
    return prompt


def generate_answer(question, chunks, tokenizer, model):
    prompt = build_prompt(question, chunks)

    inputs = tokenizer(
        prompt,
        return_tensors="pt",
        truncation=True,
        max_length=512
    )

    with torch.no_grad():
        output_ids = model.generate(
            inputs["input_ids"],
            max_new_tokens=200,
            num_beams=4,
            early_stopping=True
        )

    answer = tokenizer.decode(
        output_ids[0],
        skip_special_tokens=True
    )
    return answer.strip()


if __name__ == "__main__":
    from retriver import load_vectorstore, retrieve_chunks

    VECTORSTORE_PATH = r"D:\ml projects\vectorstore"

    print("=== Loading vectorstore ===")
    vs = load_vectorstore(VECTORSTORE_PATH)

    print("\n=== Loading LLM ===")
    tokenizer, model = load_llm()

    question = "What is backpropagation?"
    print(f"\n=== Question: {question} ===")

    print("\nRetrieving relevant chunks...")
    chunks = retrieve_chunks(question, vs)

    print("\nGenerating answer...")
    answer = generate_answer(question, chunks, tokenizer, model)

    print("\n=== Answer ===")
    print(answer)